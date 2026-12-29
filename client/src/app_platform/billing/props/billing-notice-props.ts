import type { BillingProgress } from "../types/billing-action";

export interface BillingNoticeProps {
  progress: BillingProgress;
  checkoutUrl: string | null;
  unavailable: boolean;
}
