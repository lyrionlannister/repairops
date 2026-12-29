import type { BillingOverview, Trend } from "../types/billing-overview";

export interface BillingKpiCardsProps {
  revenue: string;
  revenueByCurrency: BillingOverview["revenueByCurrency"];
  revenueTrend: Trend | null;
  newTenants: number;
  newTenantsTrend: Trend | null;
  whatsappCostTotal: string;
  whatsappCostTrend: Trend | null;
  canceledTenants: number;
  canceledTenantsTrend: Trend | null;
}
