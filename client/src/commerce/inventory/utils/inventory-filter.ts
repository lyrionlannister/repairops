import type { FilterChipOption } from "@common/types/filter-chips";
import type { InventoryFilter } from "../types/inventory-filter";
import type { InventoryStats } from "../types/inventory-stats";

const FILTERS: InventoryFilter[] = ["all", "critical", "part", "accessory", "device"];

export const readInventoryFilter = (stock: string | null, kind: string | null): InventoryFilter =>
  stock === "critical" ? "critical" : (FILTERS.find((filter) => filter === kind) ?? "all");

export const inventoryFilterParams = (
  filter: InventoryFilter,
): { stock: string | undefined; kind: string | undefined } => ({
  stock: filter === "critical" ? "critical" : undefined,
  kind: filter === "critical" || filter === "all" ? undefined : filter,
});

export const inventoryFilterOptions = (
  stats: InventoryStats | null,
): Array<FilterChipOption<InventoryFilter>> => [
  { value: "all", label: "Todo", count: stats?.skuCount },
  { value: "critical", label: "Por agotarse", count: stats?.criticalCount },
  { value: "part", label: "Refacciones", count: stats?.byKind.part },
  { value: "accessory", label: "Accesorios", count: stats?.byKind.accessory },
  { value: "device", label: "Dispositivos", count: stats?.byKind.device },
];
