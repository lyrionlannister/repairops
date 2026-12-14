import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  QueueMonitoringService,
  sanitizePayloadPreview,
  type MonitoredJob,
  type MonitoredQueue,
  type QueueSource,
} from "../../../../src/app_platform/monitoring/services/queue-monitoring.service.js";
import type { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";

function fakeJob(overrides: Partial<MonitoredJob> = {}): MonitoredJob {
  return {
    id: "job-1",
    name: "incoming",
    data: { messageId: "wamid.1", accessToken: "secreto" },
    attemptsMade: 3,
    failedReason: "boom",
    timestamp: Date.parse("2026-12-12T10:00:00Z"),
    finishedOn: Date.parse("2026-12-12T10:01:00Z"),
    getState: async () => "failed",
    retry: vi.fn(async () => undefined),
    ...overrides,
  };
}

function fakeSource(jobs: MonitoredJob[]): QueueSource & { queue: MonitoredQueue } {
  const queue: MonitoredQueue = {
    getJobCounts: async () => ({
      waiting: 2,
      active: 1,
      completed: 10,
      failed: jobs.length,
      delayed: 0,
    }),
    getFailed: async (start, end) => jobs.slice(start, end + 1),
    getJob: async (jobId) => jobs.find((job) => job.id === jobId),
    isPaused: async () => false,
  };
  return {
    queueName: "whatsapp-inbound",
    monitoringQueue: () => queue,
    isWorkerRunning: () => true,
    queue,
  };
}

function serviceWith(source: QueueSource) {
  const audit = { recordForCurrentActor: vi.fn(async () => undefined) };
  const service = QueueMonitoringService.forSources([source], audit as unknown as AuditLogService);
  return { service, audit };
}

describe("QueueMonitoringService", () => {
  it("lista conteos por cola con estado del worker", async () => {
    const { service } = serviceWith(fakeSource([fakeJob()]));
    const queues = await service.listQueues();
    expect(queues).toEqual([
      {
        name: "whatsapp-inbound",
        waiting: 2,
        active: 1,
        completed: 10,
        failed: 1,
        delayed: 0,
        paused: false,
        workerRunning: true,
      },
    ]);
  });

  it("lista fallidos paginados con payload redactado", async () => {
    const jobs = Array.from({ length: 30 }, (_, i) => fakeJob({ id: `job-${i}` }));
    const { service } = serviceWith(fakeSource(jobs));
    const page = await service.listFailed("whatsapp-inbound", 2);
    expect(page.total).toBe(30);
    expect(page.page).toBe(2);
    expect(page.jobs).toHaveLength(5);
    expect(page.jobs[0].payloadPreview).toContain("[redactado]");
    expect(page.jobs[0].payloadPreview).not.toContain("secreto");
    expect(page.jobs[0].failedAt).toBe("2026-12-12T10:01:00.000Z");
  });

  it("cola inexistente devuelve 404", async () => {
    const { service } = serviceWith(fakeSource([]));
    await expect(service.listFailed("no-existe", 1)).rejects.toMatchObject({ status: 404 });
  });

  it("reintenta un fallido y lo deja en bitácora", async () => {
    const job = fakeJob();
    const { service, audit } = serviceWith(fakeSource([job]));
    await service.retryFailed("whatsapp-inbound", "job-1");
    expect(job.retry).toHaveBeenCalledOnce();
    expect(audit.recordForCurrentActor).toHaveBeenCalledWith(
      expect.objectContaining({ action: "monitoring.job_retried", entityId: "job-1" }),
    );
  });

  it("trabajo inexistente 404 y no fallido 409", async () => {
    const { service } = serviceWith(fakeSource([fakeJob({ getState: async () => "waiting" })]));
    await expect(service.retryFailed("whatsapp-inbound", "nope")).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.retryFailed("whatsapp-inbound", "job-1")).rejects.toMatchObject({
      status: 409,
    });
  });
});

describe("sanitizePayloadPreview", () => {
  it("trunca y redacta claves sensibles anidadas", () => {
    const preview = sanitizePayloadPreview({ nested: { password: "x", ok: "y".repeat(100) } }, 40);
    expect(preview.length).toBeLessThanOrEqual(41);
    expect(preview).not.toContain('"x"');
  });
});
