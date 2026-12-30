import type { PaymentMethod, TokenizationData } from "./payment-method";
import type { PendingCharge, PlanSummary } from "./plan";

export type ApiClient = (endpoint: string, options?: RequestInit) => Promise<Response>;

/** Resultado de una petición de cobro. */
export type BillingResult =
  | { kind: "ok"; response: Response }
  | { kind: "fiscal_profile_required" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

export type BillingFailure = Exclude<BillingResult, { kind: "ok" }>;

/** Qué debe pasar en el plan para dar una orden por terminada. */
export type BillingGoal =
  | { kind: "purchase"; itemCode: string }
  | {
      kind: "subscription";
      isMet: (plan: PlanSummary) => boolean;
      /** Qué cobro pendiente se ofrece pagar; sin esto, ninguno. */
      offers?: (charge: PendingCharge) => boolean;
    }
  | { kind: "resume" };

export type PollOutcome =
  | { status: "checkout"; url: string; plan: PlanSummary }
  | { status: "done"; message: string | null; plan: PlanSummary }
  | { status: "failed"; message: string }
  | { status: "timeout" }
  | { status: "aborted" };

export type BillingProgress = "idle" | "processing" | Exclude<PollOutcome["status"], "aborted">;

export type PaymentPreparation =
  { kind: "redirected" } | { kind: "tokenization"; data: TokenizationData } | BillingFailure;

export type CardRegistration = { kind: "registered"; method: PaymentMethod } | BillingFailure;
