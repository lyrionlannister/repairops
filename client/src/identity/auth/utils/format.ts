import type { BillingCurrency } from "@/core/common/types/billing-currency";
import { formatBillingAmount } from "@/core/common/utils/billing-currency";

export const formatCurrency = (value: string, currency: BillingCurrency): string =>
  formatBillingAmount(value, currency);

export const limitLabel = (value: number | null, one: string, many: string): string =>
  value === null ? `${many} sin límite` : `${value} ${value === 1 ? one : many}`;
