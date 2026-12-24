import { useMemo } from "react";
import type { FC } from "react";
import { ApexChart } from "@ui/chart/apex-chart";
import { ChartPlaceholder } from "@ui/chart/chart-placeholder";
import { buildConversationsAreaOptions, buildConversationsBarOptions, buildBusinessStackedBarOptions } from "../utils/chart-options";
import type { DashboardSecondaryChartsProps } from "../props/dashboard-secondary-charts-props";

const CHART_HEIGHT = 230;

export const DashboardSecondaryCharts: FC<DashboardSecondaryChartsProps> = ({
  daily,
  monthly,
  dailyCategories,
  monthLabels,
  year,
  monthlyBusinessSeries,
  currencyFormatter,
  dailyLoading = false,
  monthlyLoading = false,
}) => {
  const dailyOptions = useMemo(() => buildConversationsAreaOptions(dailyCategories), [dailyCategories]);
  const monthlyOptions = useMemo(() => buildConversationsBarOptions(monthLabels), [monthLabels]);
  const businessOptions = useMemo(
    () => buildBusinessStackedBarOptions(monthLabels, currencyFormatter),
    [monthLabels, currencyFormatter],
  );
  const dailySeries = useMemo(() => [{ name: "Mensajes", data: daily.map((p) => p.count) }], [daily]);
  const monthlySeries = useMemo(
    () => [{ name: "Conversaciones", data: monthly.map((p) => p.count) }],
    [monthly],
  );
  const businessSeries = useMemo(
    () =>
      monthlyBusinessSeries && [
        { name: "Ventas", data: monthlyBusinessSeries.salesData },
        { name: "Cobros de reparaciones", data: monthlyBusinessSeries.repairsData },
      ],
    [monthlyBusinessSeries],
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white px-5 pt-5 dark:border-gray-800 dark:bg-white/3 sm:px-6 sm:pt-6">
        <div className="mb-1">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Conversaciones por día</h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Últimos 30 días</p>
        </div>
        <div className="max-w-full overflow-x-auto">
          {dailyLoading ? (
            <ChartPlaceholder height={CHART_HEIGHT} />
          ) : (
            <ApexChart options={dailyOptions} series={dailySeries} type="area" height={CHART_HEIGHT} />
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white px-5 pt-5 dark:border-gray-800 dark:bg-white/3 sm:px-6 sm:pt-6">
        <div className="mb-1">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Conversaciones por mes</h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Total cobrado por mes, {year}</p>
        </div>
        <div className="max-w-full overflow-x-auto">
          {monthlyLoading ? (
            <ChartPlaceholder height={CHART_HEIGHT} />
          ) : (
            <ApexChart options={monthlyOptions} series={monthlySeries} type="bar" height={CHART_HEIGHT} />
          )}
        </div>
      </div>

      {businessSeries && (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white px-5 pt-5 dark:border-gray-800 dark:bg-white/3 sm:px-6 sm:pt-6">
          <div className="mb-1">
            <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Ventas vs. cobros de reparaciones (mes)</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Total mensual del año {year}</p>
          </div>
          <div className="max-w-full overflow-x-auto">
            {monthlyLoading ? (
              <ChartPlaceholder height={CHART_HEIGHT} />
            ) : (
              <ApexChart options={businessOptions} series={businessSeries} type="bar" height={CHART_HEIGHT} />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
