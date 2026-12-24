import { Children, isValidElement, type FC, type ReactNode } from "react";
import { Button } from "../button/button";
import { TableSkeleton } from "../skeleton/table-skeleton";
import { EmptyState } from "./empty-state";
import { ScrollTable } from "./scroll-table";
import { TablePaginationFooter } from "./table-pagination-footer";
import type { DataTableProps } from "../../../props/data-table-props";

const MAX_SKELETON_ROWS = 10;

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
  ...table
}) => {
  // Recargar con filas ya pintadas (tras guardar, cambiar de estado, etc.) no
  // vuelve al spinner: la tabla se queda y solo se atenua, sin saltos de alto.
  const initialLoading = loading && isEmpty;
  const showBody = !initialLoading && !error && !isEmpty;

  return (
    <div
      aria-busy={loading}
      className={`flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm transition-opacity dark:border-gray-800 dark:bg-white/3 ${loading && !initialLoading ? "opacity-70" : ""} ${containerClassName}`}
    >
      {toolbar}
      {initialLoading ? (
        <>
          <span className="sr-only">{loadingText}</span>
          <TableSkeleton
            {...table}
            columns={columnCount(table.colgroup)}
            rows={Math.min(pagination?.pageSize ?? 5, MAX_SKELETON_ROWS)}
          />
        </>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-4 p-10 text-center">
          <p className="text-sm text-error-500">{error}</p>
          {onRetry && (
            <Button variant="outline" onClick={onRetry}>
              Reintentar
            </Button>
          )}
        </div>
      ) : isEmpty ? (
        <EmptyState {...empty} />
      ) : (
        <ScrollTable {...table} />
      )}

      {showBody && pagination && pagination.totalItems > 0 && (
        <TablePaginationFooter {...pagination} />
      )}
    </div>
  );
};
