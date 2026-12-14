import type { ReactNode } from "react";
import type { RoutePrefetchFn } from "../types/route-prefetch";

export interface RoutePrefetchProps {
  prefetch?: RoutePrefetchFn;
  children: ReactNode;
}
