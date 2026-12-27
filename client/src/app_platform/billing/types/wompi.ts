import type { BillingCurrency } from "@common/types/billing-currency";

export interface WompiAcceptance {
  publicKey: string;
  apiUrl: string;
  tokenizationKey: string;
  acceptanceToken: string;
  acceptancePermalink: string;
  personalDataAuthToken: string;
  personalDataAuthPermalink: string;
}

export interface WompiPaymentSource {
  type: "CARD" | "NEQUI";
  brand: string | null;
  lastFour: string | null;
  expMonth: number | null;
  expYear: number | null;
  autoCharge: boolean;
}

export interface WompiPendingPayment {
  amount: string;
  currency: BillingCurrency;
  periodStart: string;
  periodEnd: string;
  checkoutUrl: string;
}

export interface WompiCardForm {
  number: string;
  cvc: string;
  expMonth: string;
  expYear: string;
  cardHolder: string;
}

export interface WompiCardToken {
  id: string;
  brand: string;
  lastFour: string;
  expMonth: string;
  expYear: string;
}

export type ThreeDsFailure =
  | "declined"
  | "authentication_error"
  | "not_supported"
  | "expired"
  | "superseded";

export interface WompiCardAttempt {
  id: string;
  status: "pending" | "active" | "replaced" | "failed";
  failureReason: ThreeDsFailure | null;
  paymentSource: WompiPaymentSource;
  challenge: { step: string | null; stepStatus: string | null; html: string | null } | null;
}

export interface BrowserInfo {
  colorDepth: string;
  screenHeight: string;
  screenWidth: string;
  language: string;
  userAgent: string;
  timezone: string;
}
