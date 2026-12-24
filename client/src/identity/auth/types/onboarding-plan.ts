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

export interface CurrentPlan {
  plan: { name: string } | null;
  billingProvider: "stripe" | "wompi";
  status: "incomplete" | "trialing" | "active" | "past_due" | "canceled";
}

export interface SelectPlanResponse {
  checkoutUrl: string;
}
