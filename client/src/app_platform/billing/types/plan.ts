import type { BillingCurrency } from "@common/types/billing-currency";

export interface PlanSummary {
  // null = onboarding: el owner todavía no elige plan.
  plan: { key: PlanKey; name: string; maxUsers: number | null; maxBranches: number | null } | null;
  status: SubscriptionStatus;
  currency: BillingCurrency;
  country: "CO" | "MX";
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
  /** Cobros por pagar con enlace vigente. */
  pendingCharges: PendingCharge[];
  /** El cobro más reciente que no es de suscripción. */
  lastCharge: LastCharge | null;
  /** La última orden que no prosperó. */
  lastFailure: { operation: string; code: string; at: string } | null;
}

export interface PendingCharge {
  chargeId: string;
  kind: "subscription" | "extra" | "whatsapp";
  itemCode: string;
  quantity: number;
  amount: string;
  currency: BillingCurrency;
  periodStart: string | null;
  periodEnd: string | null;
  checkoutUrl: string;
  expiresAt: string | null;
}

export interface LastCharge {
  itemCode: string;
  quantity: number;
  status: "pending" | "approved" | "declined" | "error" | "voided" | "expired";
  failureReason: string | null;
  occurredAt: string;
}

export type PlanKey = "basico" | "crecimiento" | "cadena" | "platform";

export type SubscriptionStatus = "incomplete" | "trialing" | "active" | "past_due" | "canceled";
