/** Lo que responde `POST /billing/payment-method/prepare`. */
export interface PaymentMethodPreparation {
  type: "browser_tokenization" | "hosted_page";
  gateway: string;
  environment: string;
  data: Record<string, unknown>;
}

/** Datos con los que el navegador tokeniza la tarjeta. */
export interface TokenizationData {
  apiUrl: string;
  publicKey: string;
  tokenizationKey: string;
  acceptanceToken: string;
  acceptanceLink: string;
  personalDataToken: string;
  personalDataLink: string;
}

export interface PaymentMethod {
  id: string;
  brand: string | null;
  last4: string | null;
  expiryMonth: string | null;
  expiryYear: string | null;
  autoCharge: boolean;
  status: "pending_authentication" | "available" | "declined" | "inactive";
  failureReason: string | null;
  threeDs?: { step?: string; stepStatus?: string; html?: string };
}

export interface CardForm {
  number: string;
  cvc: string;
  expMonth: string;
  expYear: string;
  cardHolder: string;
}

export interface CardToken {
  id: string;
  brand: string;
  lastFour: string;
  expMonth: string;
  expYear: string;
}

export interface BrowserInfo {
  colorDepth: string;
  screenHeight: string;
  screenWidth: string;
  language: string;
  userAgent: string;
  timezone: string;
}
