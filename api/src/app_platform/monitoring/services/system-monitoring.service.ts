import { readFile, statfs } from "node:fs/promises";
import os from "node:os";
import { singleton } from "tsyringe";
import { optionalEnv, optionalEnvNumber } from "../../../core/config/env.js";
import { ChatRetentionService } from "../../../messaging/chats/services/chat-retention.service.js";
import { HealthService } from "./health.service.js";
import { QueueMonitoringService, type QueueSummary } from "./queue-monitoring.service.js";

export type ServiceState = "ok" | "degraded" | "down";

export interface ServiceStatus {
  name: string;
  status: ServiceState;
  latencyMs: number | null;
  detail: string | null;
  lastRunAt?: string | null;
  checkedAt: string;
}

export interface SystemReport {
  checkedAt: string;
  overall: ServiceState;
  server: {
    cpu: {
      cores: number;
      usedPercent: number;
      load1: number;
      load5: number;
      load15: number;
      loadPercent: number;
    };
    memory: { totalBytes: number; freeBytes: number; usedBytes: number; usedPercent: number };
    disk: { path: string; totalBytes: number; freeBytes: number; usedPercent: number } | null;
    network: { rxBytes: number; txBytes: number } | null;
    processUptimeSeconds: number;
    hostUptimeSeconds: number;
    nodeVersion: string;
    apiVersion: string;
  };
  services: ServiceStatus[];
  queues: QueueSummary[] | null;
}

export const DEFAULT_MEMORY_DEGRADED_PERCENT = 90;
export const DEFAULT_DISK_DEGRADED_PERCENT = 85;

const percent = (used: number, total: number): number =>
  total > 0 ? Math.round((used / total) * 1000) / 10 : 0;

interface CpuTimes {
  idle: number;
  total: number;
}

const readCpuTimes = (): CpuTimes =>
  os.cpus().reduce(
    (acc, cpu) => {
      const { user, nice, sys, idle, irq } = cpu.times;
      return { idle: acc.idle + idle, total: acc.total + user + nice + sys + idle + irq };
    },
    { idle: 0, total: 0 },
  );

// Sin muestra previa no hay delta: se toma una segunda tras este intervalo.
const FIRST_CPU_SAMPLE_MS = 250;

// Foto en vivo del servidor y sus servicios, solo admin de plataforma.
// Un servicio caído se reporta `down` sin tumbar el endpoint completo.
@singleton()
export class SystemMonitoringService {
  constructor(
    private health: HealthService,
    private queues: QueueMonitoringService,
    private retention: ChatRetentionService,
  ) {}

  private lastCpu: CpuTimes | null = null;

  async report(): Promise<SystemReport> {
    const checkedAt = new Date().toISOString();
    const [health, queueSummaries, n8n, disk, network, cpuUsedPercent] = await Promise.all([
      this.health.check(),
      this.queues.listQueues().catch(() => null),
      this.checkAutomation(checkedAt),
      this.diskUsage(),
      this.networkTotals(),
      this.cpuUsedPercent(),
    ]);

    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();
    const memoryUsedPercent = percent(totalMemory - freeMemory, totalMemory);
    const [load1, load5, load15] = os.loadavg();
    const cores = os.cpus().length;

    const services: ServiceStatus[] = [
      { name: "api", status: "ok", latencyMs: null, detail: null, checkedAt },
      {
        name: "database",
        status: health.checks.database?.status === "ok" ? "ok" : "down",
        latencyMs: health.checks.database?.latencyMs ?? null,
        detail: null,
        checkedAt,
      },
      {
        name: "redis",
        status: health.checks.redis?.status === "ok" ? "ok" : "down",
        latencyMs: health.checks.redis?.latencyMs ?? null,
        detail: null,
        checkedAt,
      },
      n8n,
      this.retentionStatus(checkedAt),
      ...(queueSummaries ?? []).map((queue): ServiceStatus => ({
        name: `worker:${queue.name}`,
        status: queue.workerRunning ? (queue.paused ? "degraded" : "ok") : "down",
        latencyMs: null,
        detail: queue.paused ? "Cola pausada" : null,
        checkedAt,
      })),
    ];
    if (queueSummaries === null) {
      services.push({
        name: "queues",
        status: "down",
        latencyMs: null,
        detail: "No se pudieron consultar las colas",
        checkedAt,
      });
    }

    const memoryThreshold = optionalEnvNumber(
      "MONITORING_MEMORY_DEGRADED_PERCENT",
      DEFAULT_MEMORY_DEGRADED_PERCENT,
    );
    const diskThreshold = optionalEnvNumber(
      "MONITORING_DISK_DEGRADED_PERCENT",
      DEFAULT_DISK_DEGRADED_PERCENT,
    );
    const resourceDegraded =
      memoryUsedPercent >= memoryThreshold || (disk !== null && disk.usedPercent >= diskThreshold);

    const overall: ServiceState = services.some((service) => service.status === "down")
      ? "down"
      : resourceDegraded || services.some((service) => service.status === "degraded")
        ? "degraded"
        : "ok";

    return {
      checkedAt,
      overall,
      server: {
        cpu: {
          cores,
          usedPercent: cpuUsedPercent,
          load1,
          load5,
          load15,
          loadPercent: percent(load1, cores),
        },
        memory: {
          totalBytes: totalMemory,
          freeBytes: freeMemory,
          usedBytes: totalMemory - freeMemory,
          usedPercent: memoryUsedPercent,
        },
        disk,
        network,
        processUptimeSeconds: Math.floor(process.uptime()),
        hostUptimeSeconds: Math.floor(os.uptime()),
        nodeVersion: process.version,
        apiVersion: optionalEnv("APP_VERSION", "desconocida"),
      },
      services,
      queues: queueSummaries,
    };
  }

  private async cpuUsedPercent(): Promise<number> {
    let previous = this.lastCpu;
    if (!previous) {
      previous = readCpuTimes();
      await new Promise((resolve) => setTimeout(resolve, FIRST_CPU_SAMPLE_MS));
    }
    const current = readCpuTimes();
    this.lastCpu = current;
    const total = current.total - previous.total;
    return total > 0 ? percent(total - (current.idle - previous.idle), total) : 0;
  }

  // Contadores acumulados de /proc/net/dev (sin loopback); el cliente los convierte
  // en bytes/s comparando muestras. Fuera de Linux no existe y se reporta null.
  private async networkTotals(): Promise<SystemReport["server"]["network"]> {
    try {
      const content = await readFile("/proc/net/dev", "utf8");
      let rxBytes = 0;
      let txBytes = 0;
      for (const line of content.split("\n").slice(2)) {
        const [iface, data] = line.split(":");
        if (!data || iface.trim() === "lo") continue;
        const fields = data.trim().split(/\s+/).map(Number);
        rxBytes += fields[0] ?? 0;
        txBytes += fields[8] ?? 0;
      }
      return { rxBytes, txBytes };
    } catch {
      return null;
    }
  }

  private retentionStatus(checkedAt: string): ServiceStatus {
    const status = this.retention.status();
    return {
      name: "chat-retention",
      status: status.running ? "ok" : "down",
      latencyMs: null,
      detail: status.lastRunAt ? null : "Aún sin corridas",
      lastRunAt: status.lastRunAt ?? null,
      checkedAt,
    };
  }

  private async checkAutomation(checkedAt: string): Promise<ServiceStatus> {
    const host = optionalEnv("AUTOMATION_HOST", "automation");
    const port = optionalEnvNumber("AUTOMATION_PORT", 5678);
    const timeoutMs = optionalEnvNumber("HEALTH_CHECK_TIMEOUT_MS", 2000);
    const startedAt = Date.now();
    try {
      const response = await fetch(`http://${host}:${port}/healthz`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      return {
        name: "automation",
        status: response.ok ? "ok" : "degraded",
        latencyMs: Date.now() - startedAt,
        detail: response.ok ? null : `HTTP ${response.status}`,
        checkedAt,
      };
    } catch {
      return {
        name: "automation",
        status: "down",
        latencyMs: Date.now() - startedAt,
        detail: "Sin respuesta en /healthz",
        checkedAt,
      };
    }
  }

  private async diskUsage(): Promise<SystemReport["server"]["disk"]> {
    const path = optionalEnv("MONITORING_DATA_PATH", process.cwd());
    try {
      const stats = await statfs(path);
      const totalBytes = stats.blocks * stats.bsize;
      const freeBytes = stats.bavail * stats.bsize;
      return {
        path,
        totalBytes,
        freeBytes,
        usedPercent: percent(totalBytes - freeBytes, totalBytes),
      };
    } catch {
      return null;
    }
  }
}
