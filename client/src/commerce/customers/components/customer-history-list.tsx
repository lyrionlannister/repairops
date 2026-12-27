import type { FC } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { TablePaginationFooter } from "@ui/table/table-pagination-footer";
import { usePaginatedList } from "@common/hooks/use-paginated-list";
import type { CustomerHistoryListProps } from "../props/customer-tabs-props";

export const CustomerHistoryList: FC<CustomerHistoryListProps> = ({ rows, empty }) => {
  const { pageItems, setPage, setPageSize, ...pagination } = usePaginatedList(rows);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{empty}</p>
      ) : (
        <>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {pageItems.map((row) => (
              <li key={row.key}>
                <Link
                  to={row.href}
                  className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-gray-50 dark:hover:bg-white/3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
                      {row.title}
                    </span>
                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                      {row.subtitle}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-semibold text-gray-800 tabular-nums dark:text-white/90">
                      {row.amount}
                    </span>
                    {row.badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${row.badge.className}`}
                      >
                        {row.badge.label}
                      </span>
                    )}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-gray-400" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          {pagination.totalPages > 1 && (
            <TablePaginationFooter
              {...pagination}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </>
      )}
    </div>
  );
};
