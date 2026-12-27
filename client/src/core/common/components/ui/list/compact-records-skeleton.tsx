import type { FC } from "react";
import type { CompactRecordsSkeletonProps } from "../../../props/compact-records-skeleton-props";
import { Skeleton } from "../skeleton/skeleton";

export const CompactRecordsSkeleton: FC<CompactRecordsSkeletonProps> = ({ rows }) => (
  <div className="divide-y divide-gray-100 dark:divide-gray-800">
    {Array.from({ length: rows }, (_, index) => (
      <div key={index} className="flex h-16 items-center gap-3 px-4">
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
        <Skeleton className="h-4 w-16" />
      </div>
    ))}
  </div>
);
