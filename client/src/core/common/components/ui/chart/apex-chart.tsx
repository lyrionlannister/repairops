import { lazy, Suspense, useMemo } from "react";
import type { FC } from "react";
import type { Props } from "react-apexcharts";
import { ChartPlaceholder } from "./chart-placeholder";
import "./apex-chart.css";

const ReactApexChart = lazy(() => import("react-apexcharts"));

// En móvil la animación de entrada cuesta long tasks en CPUs lentas y no aporta lectura.
const STILL_CHARTS_QUERY = "(max-width: 767px), (prefers-reduced-motion: reduce)";

export const ApexChart: FC<Props> = ({ options, height, ...rest }) => {
  const resolvedOptions = useMemo(
    () =>
      window.matchMedia(STILL_CHARTS_QUERY).matches
        ? { ...options, chart: { ...options?.chart, animations: { enabled: false } } }
        : options,
    [options],
  );

  return (
    <Suspense fallback={<ChartPlaceholder height={height} />}>
      <ReactApexChart options={resolvedOptions} height={height} {...rest} />
    </Suspense>
  );
};
