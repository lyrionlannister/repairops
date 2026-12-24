import type { LiveStatus } from "../types/monitoring";

export interface LiveIndicatorProps {
  status: LiveStatus;
  checkedAt: string | null;
}
