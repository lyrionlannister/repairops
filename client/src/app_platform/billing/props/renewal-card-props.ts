import type { PlanSummary } from "../types/plan";

export interface RenewalCardProps {
  summary: PlanSummary;
  hasPendingPayment: boolean;
  confirmingCancel: boolean;
  working: boolean;
  onPay: () => void;
  onResume: () => void;
  onAskCancel: () => void;
  onDismissCancel: () => void;
  onCancel: () => void;
}
