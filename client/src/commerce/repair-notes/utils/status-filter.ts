import type { FilterChipOption } from "@common/types/filter-chips";
import type { RepairNoteStats } from "../types/repair-note-stats";
import type { RepairNoteStatus, RepairNoteStatusFilter } from "../types/repair-notes";

export const STATUS_FILTERS: RepairNoteStatusFilter[] = ["all", "open", "received", "in_repair", "done", "delivered", "cancelled"];

// "open" usa el mismo criterio que el conteo "Notas abiertas" del dashboard.
export const matchesStatusFilter = (status: RepairNoteStatus, filter: RepairNoteStatusFilter): boolean => {
  if (filter === "all") return true;
  if (filter === "open") return status !== "delivered" && status !== "cancelled";
  return status === filter;
};

export const DEFAULT_STATUS_FILTER: RepairNoteStatusFilter = "open";

export const parseStatusFilter = (value: string | null): RepairNoteStatusFilter =>
  STATUS_FILTERS.find((filter) => filter === value) ?? DEFAULT_STATUS_FILTER;

export const statusFilterOptions = (
  stats: RepairNoteStats | null,
): Array<FilterChipOption<RepairNoteStatusFilter>> => {
  const count = (status: RepairNoteStatus) => (stats ? (stats.byStatus[status] ?? 0) : undefined);
  return [
    { value: "open", label: "En taller", count: stats?.open },
    { value: "done", label: "Listas", count: count("done") },
    { value: "in_repair", label: "En reparación", count: count("in_repair") },
    { value: "received", label: "Recibidas", count: count("received") },
    { value: "delivered", label: "Entregadas", count: count("delivered") },
    { value: "cancelled", label: "Canceladas", count: count("cancelled") },
    { value: "all", label: "Todas", count: stats?.total },
  ];
};
