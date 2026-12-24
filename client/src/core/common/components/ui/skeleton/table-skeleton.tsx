import type { FC } from "react";
import { ScrollTable } from "../table/scroll-table";
import { Skeleton } from "./skeleton";
import type { TableSkeletonProps } from "../../../props/table-skeleton-props";

export const TableSkeleton: FC<TableSkeletonProps> = ({ columns, rows = 5, ...table }) => (
  <ScrollTable {...table}>
    <tbody>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} className="border-b border-gray-100 last:border-0 dark:border-gray-800/50">
          {Array.from({ length: columns }, (_, column) => (
            <td key={column} className="px-4 py-4">
              <Skeleton className="my-0.5" />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </ScrollTable>
);
