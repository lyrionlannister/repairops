import type { BillingCurrency } from "@/core/common/types/billing-currency";

export type WhatsappPackageSize = 500 | 1000 | 2500;

/**
 * Precio con impuesto que publica el catálogo en `/billing/whatsapp-packages`. Sin precio
 * configurado llega `null` y la compra queda deshabilitada.
 */
export interface WhatsappPackageOption {
  size: WhatsappPackageSize;
  price: string | null;
  currency: BillingCurrency;
}
