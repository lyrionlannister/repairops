import type { FC } from "react";
import { CalendarDays, CalendarRange, Banknote, Wrench } from "lucide-react";
import { StatCard } from "./stat-card";
import { formatMoney } from "../utils/format";
import type { DashboardRevenueCardsProps } from "../props/dashboard-revenue-cards-props";

export const DashboardRevenueCards: FC<DashboardRevenueCardsProps> = ({
  monthlyRevenue,
  weeklyRevenue,
  todayRevenue,
  weeklyRepairRevenue,
  monthDelta,
  todayDelta,
  loading = false,
}) => (
  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 3xl:grid-cols-4">
    <StatCard
      icon={<Banknote />}
      iconTone="bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400"
      label="Ventas del mes"
      value={formatMoney(monthlyRevenue)}
      trend={monthDelta}
      loading={loading}
    />
    <StatCard
      icon={<CalendarRange />}
      iconTone="bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-400"
      label="Ventas de la semana"
      value={formatMoney(weeklyRevenue)}
      loading={loading}
    />
    <StatCard
      icon={<Wrench />}
      iconTone="bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400"
      label="Reparaciones de la semana"
      value={formatMoney(weeklyRepairRevenue)}
      loading={loading}
    />
    <StatCard
      icon={<CalendarDays />}
      iconTone="bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400"
      label="Ingreso del día"
      value={formatMoney(todayRevenue)}
      trend={todayDelta}
      loading={loading}
    />
  </div>
);
