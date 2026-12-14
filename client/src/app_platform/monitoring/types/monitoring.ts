export type ServiceState = "ok" | "degraded" | "down";

export interface ServiceStatus {
  name: string;
  status: ServiceState;
  latencyMs: number | null;
  detail: string | null;
  lastRunAt?: string | null;
  checkedAt: string;
}

export interface NetworkTotals {
  rxBytes: number;
  txBytes: number;
}

export interface ServerMetrics {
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
  network: NetworkTotals | null;
  processUptimeSeconds: number;
  hostUptimeSeconds: number;
  nodeVersion: string;
  apiVersion: string;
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

export interface SystemReport {
  checkedAt: string;
  overall: ServiceState;
  server: ServerMetrics;
  services: ServiceStatus[];
  queues: QueueSummary[] | null;
}

export interface MonitoringSnapshotEvent {
  type: "monitoring:snapshot";
  report: SystemReport;
}

export type LiveStatus = "connecting" | "live" | "offline";

export interface UsageSample {
  time: string;
  timestamp: number;
  cpu: number;
  memory: number;
  network: NetworkTotals | null;
}

export type UsageMetric = "cpu" | "memory" | "network";

export interface UsageMetricOption {
  key: UsageMetric;
  label: string;
}

export interface NetworkRates {
  rx: number[];
  tx: number[];
}

export interface ServiceMeta {
  name: string;
  role: string;
}

export type UsageTone = "ok" | "warning" | "danger" | "neutral";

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
