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
    cpu: { cores: number; load1: number; load5: number; load15: number; loadPercent: number };
    memory: { totalBytes: number; freeBytes: number; usedBytes: number; usedPercent: number };
    disk: { path: string; totalBytes: number; freeBytes: number; usedPercent: number } | null;
    processUptimeSeconds: number;
    hostUptimeSeconds: number;
    nodeVersion: string;
    apiVersion: string;
  };
  services: ServiceStatus[];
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

export interface FailedJob {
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
  jobs: FailedJob[];
}
