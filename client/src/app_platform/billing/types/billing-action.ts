import type { PaymentMethod, TokenizationData } from "./payment-method";

export type ApiClient = (endpoint: string, options?: RequestInit) => Promise<Response>;

/** Resultado de una petición de cobro. */
export type BillingResult =
  | { kind: "ok"; response: Response }
  | { kind: "fiscal_profile_required" }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

export type BillingFailure = Exclude<BillingResult, { kind: "ok" }>;

export type PollResult = "checkout" | "done" | "timeout" | "aborted";

export type BillingProgress = "idle" | "processing" | "checkout" | "done" | "timeout";

export type PaymentPreparation =
  { kind: "redirected" } | { kind: "tokenization"; data: TokenizationData } | BillingFailure;

export type CardRegistration = { kind: "registered"; method: PaymentMethod } | BillingFailure;
