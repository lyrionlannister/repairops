import type { BillingCurrency } from "@common/types/billing-currency";

export interface PlanSummary {
  // null = onboarding: el owner todavía no elige plan.
  plan: { key: PlanKey; name: string; maxUsers: number | null; maxBranches: number | null } | null;
  status: SubscriptionStatus;
  currency: BillingCurrency;
  currentPeriodEnd: string | null;
  billingInterval: "month" | "year" | null;
  pendingPlan: { key: PlanKey; name: string; billingInterval: "month" | "year" } | null;
  cancelAtPeriodEnd: boolean;
  extraUsers: number;
  extraBranches: number;
  limits: { users: number | null; branches: number | null } | null;
  usage: { users: number; branches: number };
  /** El servicio de pagos ya conoce al taller. */
  customerReady: boolean;
  /** Enlace del cobro pendiente. */
  checkoutUrl: string | null;
  /** Queda una orden de cobro por resolver. */
  processing: boolean;
}

export type PlanKey = "basico" | "crecimiento" | "cadena" | "platform";

export type SubscriptionStatus = "incomplete" | "trialing" | "active" | "past_due" | "canceled";
