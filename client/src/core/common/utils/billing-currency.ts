import type { BillingCurrency } from "../types/billing-currency";

// COP se cobra sin centavos: mostrar ",00" en cada precio solo agrega ruido.
const FORMATTERS: Record<BillingCurrency, Intl.NumberFormat> = {
  MXN: new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
  COP: new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }),
};

export const formatBillingAmount = (amount: string, currency: BillingCurrency): string =>
  FORMATTERS[currency].format(Number(amount));
