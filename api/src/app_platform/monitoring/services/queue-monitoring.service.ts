import { singleton } from "tsyringe";
import { optionalEnvNumber } from "../../../core/config/env.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { WhatsappInboundQueueService } from "../../../messaging/whatsapp-official/services/whatsapp-inbound-queue.service.js";
import { WhatsappAutomationQueueService } from "../../../messaging/whatsapp-official/services/whatsapp-automation-queue.service.js";

// Vista mínima de una cola BullMQ para monitoreo. Los servicios de cola
// reales la cumplen; las pruebas usan dobles sin Redis.
export interface MonitoredJob {
  id?: string;
  name: string;
  data: unknown;
  attemptsMade: number;
  failedReason?: string;
  timestamp: number;
  finishedOn?: number;
  getState(): Promise<string>;
  retry(): Promise<void>;
}

export interface MonitoredQueue {
  getJobCounts(...types: string[]): Promise<Record<string, number>>;
  getFailed(start: number, end: number): Promise<MonitoredJob[]>;
  getJob(jobId: string): Promise<MonitoredJob | undefined>;
  isPaused(): Promise<boolean>;
}

export interface QueueSource {
  queueName: string;
  monitoringQueue(): MonitoredQueue;
  isWorkerRunning(): boolean;
}

export interface QueueSummary {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: boolean;
  workerRunning: boolean;
}

export interface FailedJobSummary {
  id: string;
  name: string;
  attemptsMade: number;
  failedReason: string | null;
  createdAt: string;
  failedAt: string | null;
  payloadPreview: string;
}

export interface FailedJobsPage {
  queue: string;
  page: number;
  pageSize: number;
  total: number;
  jobs: FailedJobSummary[];
}

const COUNT_TYPES = ["waiting", "active", "completed", "failed", "delayed"] as const;
const SENSITIVE_KEY = /token|secret|password|passwd|authorization|api[-_]?key|credential/i;

export const DEFAULT_FAILED_PAGE_SIZE = 25;
export const DEFAULT_PAYLOAD_MAX_CHARS = 500;

// El payload puede traer datos del tenant: se redactan claves sensibles y se
// trunca antes de salir del API, aunque el lector sea el admin de plataforma.
export function sanitizePayloadPreview(data: unknown, maxChars: number): string {
  let text: string;
  try {
    text =
      JSON.stringify(data, (key, value: unknown) =>
        SENSITIVE_KEY.test(key) ? "[redactado]" : value,
      ) ?? "null";
  } catch {
    text = "[payload no serializable]";
  }
  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text;
}

function toFailedSummary(job: MonitoredJob, maxChars: number): FailedJobSummary {
  return {
    id: job.id ?? "",
    name: job.name,
    attemptsMade: job.attemptsMade,
    failedReason: job.failedReason ?? null,
    createdAt: new Date(job.timestamp).toISOString(),
    failedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
    payloadPreview: sanitizePayloadPreview(job.data, maxChars),
  };
}

// Monitoreo de colas BullMQ, solo para admin de plataforma (los permisos los
// exigen las rutas). Las colas se descubren desde sus servicios dueños: si
// mañana nace otra cola, se registra aquí su servicio y aparece sola.
@singleton()
export class QueueMonitoringService {
  private readonly sources: QueueSource[];

  constructor(
    inboundQueue: WhatsappInboundQueueService,
    automationQueue: WhatsappAutomationQueueService,
    private auditLog: AuditLogService,
  ) {
    this.sources = [inboundQueue, automationQueue];
  }

  // Para pruebas: fuentes dobles sin tocar Redis ni la bitácora real.
  static forSources(sources: QueueSource[], auditLog: AuditLogService): QueueMonitoringService {
    const service = Object.create(QueueMonitoringService.prototype) as QueueMonitoringService;
    Object.assign(service, { sources, auditLog });
    return service;
  }

  queueNames(): string[] {
    return this.sources.map((source) => source.queueName);
  }

  async listQueues(): Promise<QueueSummary[]> {
    return Promise.all(this.sources.map((source) => this.summarize(source)));
  }

  async listFailed(queueName: string, page: number): Promise<FailedJobsPage> {
    const source = this.requireSource(queueName);
    const pageSize = Math.max(
      1,
      optionalEnvNumber("MONITORING_FAILED_PAGE_SIZE", DEFAULT_FAILED_PAGE_SIZE),
    );
    const safePage = Math.max(1, Math.floor(page) || 1);
    const queue = source.monitoringQueue();
    const counts = await queue.getJobCounts("failed");
    const start = (safePage - 1) * pageSize;
    const jobs = await queue.getFailed(start, start + pageSize - 1);
    const maxChars = Math.max(
      0,
      optionalEnvNumber("MONITORING_PAYLOAD_MAX_CHARS", DEFAULT_PAYLOAD_MAX_CHARS),
    );
    return {
      queue: queueName,
      page: safePage,
      pageSize,
      total: counts.failed ?? 0,
      jobs: jobs.map((job) => toFailedSummary(job, maxChars)),
    };
  }

  async retryFailed(queueName: string, jobId: string): Promise<{ queue: string; jobId: string }> {
    const source = this.requireSource(queueName);
    const job = await source.monitoringQueue().getJob(jobId);
    if (!job) throw new BusinessError("Trabajo no encontrado en la cola.", 404);
    const state = await job.getState();
    if (state !== "failed") {
      throw new BusinessError(`El trabajo no está fallido (estado: ${state}).`, 409);
    }
    await job.retry();
    await this.auditLog.recordForCurrentActor({
      action: AUDIT_ACTIONS.MONITORING_JOB_RETRIED,
      entity: "queue_job",
      entityId: jobId,
      details: { queue: queueName, jobName: job.name, attemptsMade: job.attemptsMade },
    });
    return { queue: queueName, jobId };
  }

  private async summarize(source: QueueSource): Promise<QueueSummary> {
    const queue = source.monitoringQueue();
    const [counts, paused] = await Promise.all([
      queue.getJobCounts(...COUNT_TYPES),
      queue.isPaused(),
    ]);
    return {
      name: source.queueName,
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      completed: counts.completed ?? 0,
      failed: counts.failed ?? 0,
      delayed: counts.delayed ?? 0,
      paused,
      workerRunning: source.isWorkerRunning(),
    };
  }

  private requireSource(queueName: string): QueueSource {
    const source = this.sources.find((candidate) => candidate.queueName === queueName);
    if (!source) throw new BusinessError("Cola no encontrada.", 404);
    return source;
  }
}
