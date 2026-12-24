import type { QueueSummary } from "../types/monitoring";

export interface FailedJobsCardProps {
  queues: QueueSummary[] | null;
  canRetry: boolean;
}
