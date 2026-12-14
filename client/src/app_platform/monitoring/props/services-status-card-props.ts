import type { ServerMetrics, ServiceStatus } from "../types/monitoring";

export interface ServicesStatusCardProps {
  services: ServiceStatus[];
  server: ServerMetrics;
}
