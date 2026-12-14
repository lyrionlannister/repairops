import { useMemo, useState } from "react";
import type { FC } from "react";
import { ApexChart } from "@ui/chart/apex-chart";
import { buildUsageChartOptions, USAGE_CHART_COLORS } from "../utils/chart-options";
import { formatPercent, formatRate } from "../utils/format";
import { USAGE_METRICS } from "../utils/labels";
import { networkRates } from "../utils/usage";
import type { UsageMetric } from "../types/monitoring";
import type { UsageChartCardProps } from "../props/usage-chart-card-props";

export const UsageChartCard: FC<UsageChartCardProps> = ({ history }) => {
  const [metric, setMetric] = useState<UsageMetric>("cpu");

  const chart = useMemo(() => {
    const categories = history.map((sample) => sample.time);
    if (metric === "network") {
      const rates = networkRates(history);
      return {
        options: buildUsageChartOptions(
          categories,
          [USAGE_CHART_COLORS.rx, USAGE_CHART_COLORS.tx],
          formatRate,
        ),
        series: [
          { name: "Recepción", data: rates.rx },
          { name: "Envío", data: rates.tx },
        ],
      };
    }
    const isCpu = metric === "cpu";
    return {
      options: buildUsageChartOptions(
        categories,
        [isCpu ? USAGE_CHART_COLORS.cpu : USAGE_CHART_COLORS.memory],
        formatPercent,
        100,
      ),
      series: [
        {
          name: isCpu ? "CPU" : "Memoria",
          data: history.map((sample) => (isCpu ? sample.cpu : sample.memory)),
        },
      ],
    };
  }, [history, metric]);

  return (
    <section className="flex h-full flex-col rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3 sm:p-6">
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Uso del servidor
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Últimos 5 minutos, desde que abriste esta página.
          </p>
        </div>
        <div
          className="flex w-full gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900 sm:w-auto"
          role="tablist"
        >
          {USAGE_METRICS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={metric === key}
              onClick={() => setMetric(key)}
              className={`min-h-11 flex-1 rounded-md px-3 text-sm font-medium transition-colors sm:min-h-9 sm:flex-none ${
                metric === key
                  ? "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white"
                  : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {history.length < 2 ? (
        <p className="flex flex-1 items-center justify-center py-16 text-sm text-gray-500 dark:text-gray-400">
          Reuniendo muestras…
        </p>
      ) : (
        <div className="-mx-2 min-w-0 flex-1">
          <ApexChart options={chart.options} series={chart.series} type="area" height={280} />
        </div>
      )}
    </section>
  );
};
