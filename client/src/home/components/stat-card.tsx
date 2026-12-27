import type { FC } from "react";
import { Skeleton } from "@ui/skeleton/skeleton";
import { TrendBadge } from "./trend-badge";
import type { StatCardProps } from "../props/stat-card-props";

export const StatCard: FC<StatCardProps> = ({ icon, iconTone, label, value, trend, loading = false }) => (
  <div className="@container rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3 md:p-6">
    <div className="flex flex-col gap-5 @min-[14rem]:flex-row @min-[14rem]:items-center @min-[14rem]:gap-4">
      <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl [&>svg]:size-5 ${iconTone}`}>{icon}</div>
      <div className="flex min-w-0 grow items-end justify-between gap-2">
        <div className="min-w-0">
          <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
          <h4 className="mt-1 text-2xl font-bold break-words text-gray-800 dark:text-white/90">
            {loading ? <Skeleton className="h-8 w-28" /> : value}
          </h4>
        </div>
        {trend !== undefined && <TrendBadge trend={trend} />}
      </div>
      {trend !== undefined && <TrendBadge trend={trend} />}
    </div>
  </div>
);
