import type { BillingProgress } from "../types/billing-action";

export interface BillingNoticeProps {
  progress: BillingProgress;
  checkoutUrl: string | null;
  /** Resultado de la orden, si terminó con algo que decir. */
  message: string | null;
  unavailable: boolean;
}
