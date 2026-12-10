import type { BillingCurrency } from "@common/types/billing-currency";

export interface WompiAcceptance {
  publicKey: string;
  apiUrl: string;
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
