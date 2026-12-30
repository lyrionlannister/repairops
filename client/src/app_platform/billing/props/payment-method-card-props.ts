import type { PaymentMethod } from "../types/payment-method";

export interface PaymentMethodCardProps {
  method: PaymentMethod | null;
  canManage: boolean;
  working: boolean;
  onEdit: () => void;
}
