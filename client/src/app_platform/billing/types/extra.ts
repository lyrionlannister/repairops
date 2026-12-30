import type { BillingCurrency } from "@common/types/billing-currency";

export type ExtraKind = "user" | "branch";

/** Precio unitario con impuesto, como lo publica el catálogo. */
export interface ExtraOption {
  kind: ExtraKind;
  price: string | null;
  currency: BillingCurrency;
}
