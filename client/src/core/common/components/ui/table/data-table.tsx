import { Children, isValidElement, type FC, type ReactNode } from "react";
import { Button } from "../button/button";
import { TableSkeleton } from "../skeleton/table-skeleton";
import { useMediaQuery } from "../../../hooks/use-media-query";
import { CompactRecords } from "../list/compact-records";
import { CompactRecordsSkeleton } from "../list/compact-records-skeleton";
import { EmptyState } from "./empty-state";
import { ScrollTable } from "./scroll-table";
import { TablePaginationFooter } from "./table-pagination-footer";
import type { DataTableProps } from "../../../props/data-table-props";

const MAX_SKELETON_ROWS = 10;
// Mismo corte que .stack-table en index.css.
const WIDE_TABLE_QUERY = "(min-width: 80rem)";

const columnCount = (colgroup: ReactNode): number =>
  isValidElement<{ children?: ReactNode }>(colgroup) ? Children.count(colgroup.props.children) : 4;

export const DataTable: FC<DataTableProps> = ({
  loading = false,
  loadingText = "Cargando...",
  error,
  onRetry,
  isEmpty,
  empty,
  pagination,
  containerClassName = "xl:flex-1 xl:min-h-0",
  toolbar,
  records,
  ...table
}) => {
  // Recargar con filas ya pintadas (tras guardar, cambiar de estado, etc.) no
  // vuelve al spinner: la tabla se queda y solo se atenua, sin saltos de alto.
  const initialLoading = loading && isEmpty;
  const isWide = useMediaQuery(WIDE_TABLE_QUERY);
  const compact = Boolean(records) && !isWide;
  const showBody = !initialLoading && !error && !isEmpty;

  return (
    <div
      aria-busy={loading}
      className={`flex flex-col ${compact ? "overflow-clip" : "overflow-hidden"} rounded-2xl border border-gray-200 bg-white shadow-theme-sm transition-opacity dark:border-gray-800 dark:bg-white/3 ${loading && !initialLoading ? "opacity-70" : ""} ${containerClassName}`}
    >
      {toolbar}
      {initialLoading ? (
        <>
          <span className="sr-only">{loadingText}</span>
          {compact ? (
            <CompactRecordsSkeleton rows={MAX_SKELETON_ROWS} />
          ) : (
            <TableSkeleton
              {...table}
              columns={columnCount(table.colgroup)}
              rows={Math.min(pagination?.pageSize ?? 5, MAX_SKELETON_ROWS)}
            />
          )}
        </>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-4 p-10 text-center">
          <p role="alert" className="text-sm text-error-500">{error}</p>
          {onRetry && (
            <Button variant="outline" onClick={onRetry}>
              Reintentar
            </Button>
          )}
        </div>
      ) : isEmpty ? (
        <EmptyState {...empty} />
      ) : compact && records ? (
        <CompactRecords records={records} />
      ) : (
        <ScrollTable {...table} />
      )}

      {showBody && pagination && pagination.totalItems > 0 && (
        <TablePaginationFooter {...pagination} />
      )}
    </div>
  );
};
