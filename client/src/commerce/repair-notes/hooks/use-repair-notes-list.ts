import { useServerList } from "@common/hooks/use-server-list";
import { useListParams } from "@common/hooks/use-list-params";
import { useListStats } from "@common/hooks/use-list-stats";
import { useBranchFilter } from "@common/hooks/use-branch-query";
import { parseStatusFilter, statusFilterOptions } from "../utils/status-filter";
import type { RepairNoteRecord, RepairNoteStatusFilter } from "../types/repair-notes";
import type { RepairNoteStats } from "../types/repair-note-stats";

export const useRepairNotesList = () => {
  const { search, setSearch, param, setFilters, paging } = useListParams();
  const statusFilter = parseStatusFilter(param("status"));
  const branchId = useBranchFilter();
  const list = useServerList<RepairNoteRecord>("/repair-notes", {
    paging,
    filters: { branchId, status: statusFilter === "all" ? undefined : statusFilter },
    errorText: "No pudimos cargar las notas.",
  });
  const stats = useListStats<RepairNoteStats>(
    "/repair-notes/stats",
    { branchId, search: paging.query.trim() },
    { refreshKey: list.refreshKey },
  );

  const setStatusFilter = (status: RepairNoteStatusFilter) => setFilters({ status });
  return {
    list,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    statusOptions: statusFilterOptions(stats),
    // Sin conteos todavía no se sabe si el taller está vacío o solo este filtro.
    hasFilters: list.hasSearch || !stats || stats.total > 0,
    onShowAll: statusFilter === "all" ? undefined : () => setStatusFilter("all"),
  };
};
