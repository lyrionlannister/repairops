import type { Trend } from "../types/dashboard-page";

export interface DashboardRevenueCardsProps {
  monthlyRevenue: string;
  weeklyRevenue: string;
  todayRevenue: string;
  weeklyRepairRevenue: string;
  monthDelta: Trend | null;
  todayDelta: Trend | null;
  loading?: boolean;
}
