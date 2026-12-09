import type { BillingCurrency } from "@/core/common/types/billing-currency";

export type BillingInterval = "month" | "year";

export interface PlanOption {
  key: "basico" | "crecimiento" | "cadena";
  name: string;
  maxUsers: number | null;
  maxBranches: number | null;
  whatsappMonthlyQuota: number | null;
  monthlyPrice: string | null;
  yearlyPrice: string | null;
  currency: BillingCurrency;
}

export interface SelectPlanResponse {
  checkoutUrl: string;
}
