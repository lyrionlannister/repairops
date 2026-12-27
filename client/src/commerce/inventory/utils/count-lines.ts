import type { FilterChipOption } from "@common/types/filter-chips";
import { matchesSearch } from "@common/utils/fold-text";
import type { CountTab, OpenCountLookupStatus } from "../types/inventory-count-page";
import type { InventoryCountItemRecord } from "../types/inventory-counts";

const isCounted = (line: InventoryCountItemRecord) => line.countedQuantity !== null;

export const missingReason = (
  line: InventoryCountItemRecord,
  missingIds: ReadonlySet<string>,
): boolean => missingIds.has(line.id) && !line.reason;

export const filterCountLines = (
  lines: InventoryCountItemRecord[],
  tab: CountTab,
  search: string,
  missingIds: ReadonlySet<string>,
): InventoryCountItemRecord[] =>
  lines.filter((line) => {
    if (tab === "pending" && isCounted(line)) return false;
    if (tab === "counted" && !isCounted(line)) return false;
    if (tab === "reason" && !missingReason(line, missingIds)) return false;
    return matchesSearch(search, line.itemName, line.itemSku);
  });

export const countProgress = (lines: InventoryCountItemRecord[]) => {
  const counted = lines.filter(isCounted).length;
  return {
    counted,
    total: lines.length,
    pending: lines.length - counted,
    percent: lines.length > 0 ? Math.round((counted / lines.length) * 100) : 0,
  };
};

export const countTabOptions = (
  lines: InventoryCountItemRecord[],
  missingIds: ReadonlySet<string>,
): Array<FilterChipOption<CountTab>> => {
  const { counted, pending, total } = countProgress(lines);
  const reason = lines.filter((line) => missingReason(line, missingIds)).length;
  return [
    ...(missingIds.size > 0
      ? [{ value: "reason" as const, label: "Falta motivo", count: reason }]
      : []),
    { value: "pending", label: "Por contar", count: pending },
    { value: "counted", label: "Contados", count: counted },
    { value: "all", label: "Todos", count: total },
  ];
};

export const startCountLabel = (status: OpenCountLookupStatus, openCountNumber?: number): string => {
  if (status === "checking") return "Buscando conteo abierto…";
  if (status === "failed") return "Reintentar";
  return openCountNumber === undefined ? "Abrir conteo" : `Continuar conteo #${openCountNumber}`;
};

export const parseCountedQuantity = (value: string): number | null =>
  /^\d{1,9}$/.test(value.trim()) ? Number(value) : null;

export const countResultLabel = (line: InventoryCountItemRecord): string => {
  if (line.countedQuantity === null) return "No contado";
  if (!line.appliedMovementId) return "Sin diferencia";
  return `Ajustado${line.reason ? ` · ${line.reason}` : ""}`;
};
