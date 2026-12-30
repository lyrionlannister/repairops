import type { PlanSummary } from "../types/plan";

export interface RenewalCardProps {
  summary: PlanSummary;
  /** Enlace del cobro de suscripción pendiente, si hay uno. */
  paymentUrl: string | null;
  confirmingCancel: boolean;
  working: boolean;
  onPay: () => void;
  onResume: () => void;
  onAskCancel: () => void;
  onDismissCancel: () => void;
  onCancel: () => void;
}
