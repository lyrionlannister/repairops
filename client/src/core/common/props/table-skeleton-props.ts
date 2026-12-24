import type { ScrollTableProps } from "./scroll-table-props";

export interface TableSkeletonProps extends Omit<ScrollTableProps, "children"> {
  columns: number;
  rows?: number;
}
