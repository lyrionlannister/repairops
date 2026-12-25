import type { WompiPaymentSource } from "../types/wompi";

export interface WompiPaymentMethodCardProps {
  source: WompiPaymentSource;
  canManage: boolean;
  onEdit: () => void;
}
