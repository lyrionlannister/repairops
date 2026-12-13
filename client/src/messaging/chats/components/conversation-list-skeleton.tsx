import type { FC } from "react";
import { Skeleton } from "@ui/skeleton/skeleton";

const ROWS = 5;

export const ConversationListSkeleton: FC = () => (
  <div className="flex flex-col py-2" aria-busy="true">
    {Array.from({ length: ROWS }, (_, i) => (
      <div key={i} className="flex items-center gap-3 px-4 py-3">
        <Skeleton variant="circle" className="size-12 shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-2.5 w-1/2" />
        </div>
      </div>
    ))}
  </div>
);
