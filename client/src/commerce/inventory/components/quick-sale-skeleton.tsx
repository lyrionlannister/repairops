import type { FC } from "react";
import { Skeleton } from "@ui/skeleton/skeleton";
import { QuickSaleLayout } from "./quick-sale-layout";

const FieldSkeleton: FC = () => (
  <div className="space-y-2">
    <Skeleton className="w-40" />
    <Skeleton className="h-11 rounded-lg" />
  </div>
);

export const QuickSaleSkeleton: FC = () => (
  <QuickSaleLayout
    busy
    main={
      <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FieldSkeleton />
          <FieldSkeleton />
        </div>
        <FieldSkeleton />
        <div className="space-y-3">
          <Skeleton className="w-24" />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Skeleton className="h-11 flex-1 rounded-lg" />
            <Skeleton className="h-11 rounded-lg sm:w-24" />
            <Skeleton className="h-11 rounded-lg sm:w-32" />
          </div>
          <Skeleton className="h-11 w-44 rounded-lg" />
        </div>
      </>
    }
    aside={
      <>
        <div className="space-y-3">
          <Skeleton className="w-1/2" />
          <Skeleton className="h-8 w-2/3" />
        </div>
        <FieldSkeleton />
        <Skeleton className="h-11 rounded-lg" />
      </>
    }
  />
);
