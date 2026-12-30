/** Respuestas del servicio de pagos. Los montos son string decimal y las fechas, ISO 8601. */

/** Lo que la pantalla necesita para registrar un método; `data` lo define la pasarela. */
export interface PaymentMethodPreparation {
  type: "browser_tokenization" | "hosted_page";
  gateway: string;
  /** Entorno de la pasarela, como el de pruebas o el de producción. */
  environment: string;
  data: Record<string, unknown>;
}

export interface PaymentMethodView {
  id: string;
  customerId: string;
  country: string;
  gateway: string;
  brand: string | null;
  last4: string | null;
  expiryMonth: string | null;
  expiryYear: string | null;
  autoCharge: boolean;
  status: "pending_authentication" | "available" | "declined" | "inactive";
  failureReason: string | null;
  /** Desafío 3DS; solo mientras el método espera autenticación. */
  threeDs?: { step?: string; stepStatus?: string; html?: string };
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionView {
  id: string;
  customerId: string;
  product: string;
  planCode: string;
  country: string;
  currency: string;
  /** Precio del periodo, sin impuesto. */
  price: string;
  /** Porcentaje, como `19.00`. */
  taxRate: string;
  periodMonths: number;
  status: "trial" | "active" | "in_grace" | "expired" | "canceled";
  paymentMethodId: string | null;
  trialEndsAt: string | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
  nextChargeAt: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  pendingChange: { planCode: string; price: string; appliesAt: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChargeView {
  id: string;
  customerId: string;
  subscriptionId: string | null;
  type: "subscription" | "one_off" | "balance_top_up" | "proration";
  channel: "auto" | "checkout";
  itemCode: string;
  concept: string;
  /** Total con impuestos. */
  amount: string;
  currency: string;
  taxRate: string;
  quantity: number | null;
  /** Precio unitario sin impuesto. */
  unitPrice: string | null;
  taxCode: string | null;
  unitMeasureCode: string | null;
  status: "pending" | "approved" | "declined" | "error" | "voided" | "expired";
  attempts: number;
  reference: string;
  gatewayReference: string | null;
  /** Solo mientras el cobro está pendiente. */
  checkoutUrl: string | null;
  expiresAt: string | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
  invoiceId: string | null;
  lastError: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
