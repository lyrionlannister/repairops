import type { ApexOptions } from "apexcharts";

export const USAGE_CHART_COLORS = {
  cpu: "#465fff",
  memory: "#12b76a",
  rx: "#0ba5ec",
  tx: "#f79009",
};

export const buildUsageChartOptions = (
  categories: string[],
  colors: string[],
  format: (value: number) => string,
  max?: number,
): ApexOptions => ({
  colors,
  chart: {
    fontFamily: "inherit",
    type: "area",
    toolbar: { show: false },
    zoom: { enabled: false },
  },
  stroke: { curve: "smooth", width: 2 },
  fill: { type: "gradient", gradient: { opacityFrom: 0.35, opacityTo: 0 } },
  dataLabels: { enabled: false },
  grid: { xaxis: { lines: { show: false } }, yaxis: { lines: { show: true } } },
  xaxis: {
    categories,
    tickAmount: 6,
    axisBorder: { show: false },
    axisTicks: { show: false },
    tooltip: { enabled: false },
  },
  yaxis: { min: 0, max, labels: { formatter: format } },
  legend: { show: colors.length > 1, position: "top", horizontalAlign: "left" },
  tooltip: { y: { formatter: format } },
});
