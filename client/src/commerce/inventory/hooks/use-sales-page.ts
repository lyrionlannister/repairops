import { useServerList } from "@common/hooks/use-server-list";
import { useListParams } from "@common/hooks/use-list-params";
import { useListStats } from "@common/hooks/use-list-stats";
import { useBranchFilter } from "@common/hooks/use-branch-query";
import type { SalePeriodFilter, SaleStats } from "../types/inventory-stats";
import type { Sale } from "../types/sales";
import { parseSalePeriod } from "../utils/sale-record";

export const useSalesPage = () => {
  const { search, setSearch, param, setFilters, paging } = useListParams();
  const period = parseSalePeriod(param("period"));
  const branchId = useBranchFilter();
  const filters = { branchId, period: period === "all" ? undefined : period };
  const list = useServerList<Sale>("/sales", {
    paging,
    filters,
    errorText: "No pudimos cargar las ventas.",
  });
  const stats = useListStats<SaleStats>(
    "/sales/stats",
    { ...filters, search: paging.query.trim() },
    { refreshKey: list.refreshKey },
  );
  return {
    search,
    setSearch,
    period,
    setPeriod: (value: SalePeriodFilter) =>
      setFilters({ period: value === "all" ? undefined : value }),
    list,
    stats,
    hasFilters: list.hasSearch || period !== "all",
  };
};
