import type { FC } from "react";
import { Skeleton } from "../skeleton/skeleton";
import type { ChartPlaceholderProps } from "../../../props/chart-placeholder-props";

export const ChartPlaceholder: FC<ChartPlaceholderProps> = ({ height = 350 }) => (
  <div style={{ height }} className="py-2">
    <Skeleton variant="block" />
  </div>
);
