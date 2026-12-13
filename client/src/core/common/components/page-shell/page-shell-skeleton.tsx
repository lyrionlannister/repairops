import { useLocation } from "react-router";

import { Skeleton } from "@ui/skeleton/skeleton";
import { PageShellFrame } from "./page-shell-frame";
import type { PageShellSkeletonProps } from "../../props/page-shell-skeleton-props";

export const PageShellSkeleton = ({ scrollHeader, children }: PageShellSkeletonProps) => {
  const { pathname } = useLocation();

  return (
    <PageShellFrame
      showBack={pathname !== "/home"}
      scrollHeader={scrollHeader}
      heading={
        <>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-5 w-72 max-w-full" />
        </>
      }
    >
      <div aria-busy="true" className="flex flex-1 flex-col gap-6">
        {children ?? <Skeleton variant="block" className="h-96" />}
      </div>
    </PageShellFrame>
  );
};
