import type { BillingFailure } from "../types/billing-action";

export interface PaymentMethodSectionProps {
  canManage: boolean;
  report: (failure: BillingFailure) => void;
}
