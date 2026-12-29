import type { BillingCurrency } from "@common/types/billing-currency";

export interface PendingPaymentCardProps {
  checkoutUrl: string;
  currency: BillingCurrency;
}
