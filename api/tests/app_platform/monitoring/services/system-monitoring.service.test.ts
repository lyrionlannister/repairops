import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { SystemMonitoringService } from "../../../../src/app_platform/monitoring/services/system-monitoring.service.js";
import type { HealthService } from "../../../../src/app_platform/monitoring/services/health.service.js";
import type { QueueMonitoringService } from "../../../../src/app_platform/monitoring/services/queue-monitoring.service.js";
import type { ChatRetentionService } from "../../../../src/messaging/chats/services/chat-retention.service.js";

function build(overrides: { redisOk?: boolean; queuesFail?: boolean } = {}) {
  const health = {
    check: async () => ({
      status: overrides.redisOk === false ? "unhealthy" : "healthy",
      checks: {
        database: { status: "ok", latencyMs: 3 },
        redis: { status: overrides.redisOk === false ? "error" : "ok", latencyMs: 2 },
      },
    }),
  } as unknown as HealthService;
  const queues = {
    listQueues: async () => {
      if (overrides.queuesFail) throw new Error("redis caído");
      return [
        {
          name: "whatsapp-inbound",
          waiting: 0,
          active: 0,
          completed: 5,
          failed: 1,
          delayed: 0,
          paused: false,
          workerRunning: true,
        },
      ];
    },
  } as unknown as QueueMonitoringService;
  const retention = {
    status: () => ({
      running: true,
      lastRunAt: "2026-12-12T10:00:00.000Z",
      lastErrorAt: null,
      intervalMs: 3600000,
    }),
  } as unknown as ChatRetentionService;
  return new SystemMonitoringService(health, queues, retention);
}

describe("SystemMonitoringService", () => {
  it("reporta servidor y servicios con la forma esperada", async () => {
    process.env.AUTOMATION_HOST = "127.0.0.1";
    process.env.AUTOMATION_PORT = "1";
    const report = await build().report();
    expect(report.server.cpu.cores).toBeGreaterThan(0);
    expect(report.server.memory.totalBytes).toBeGreaterThan(0);
    expect(report.server.nodeVersion).toMatch(/^v\d+/);
    expect(report.server.cpu.usedPercent).toBeGreaterThanOrEqual(0);
    expect(report.server.cpu.usedPercent).toBeLessThanOrEqual(100);
    expect(report.queues?.map((queue) => queue.name)).toContain("whatsapp-inbound");
    const names = report.services.map((service) => service.name);
    expect(names).toContain("database");
    expect(names).toContain("worker:whatsapp-inbound");
    expect(names).toContain("chat-retention");
    const retention = report.services.find((service) => service.name === "chat-retention");
    expect(retention?.lastRunAt).toBe("2026-12-12T10:00:00.000Z");
    expect(retention?.detail).toBeNull();
  });

  it("servicio caído se reporta down sin tumbar el endpoint", async () => {
    const report = await build({ redisOk: false, queuesFail: true }).report();
    expect(report.services.find((s) => s.name === "redis")?.status).toBe("down");
    expect(report.services.find((s) => s.name === "queues")?.status).toBe("down");
    expect(report.overall).toBe("down");
  });
});
