import type { ServiceStatus } from "../types/monitoring";

export interface ServiceDetailModalProps {
  service: ServiceStatus | null;
  onClose: () => void;
}
