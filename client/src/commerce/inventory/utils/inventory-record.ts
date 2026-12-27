import { ArrowUpDown, Pencil, Trash2 } from "lucide-react";
import type { RecordAction, RecordView } from "@common/types/record-view";
import type { InventoryItem } from "../types/inventory";
import type { InventoryRecordActions } from "../types/inventory-record-actions";
import { KIND_LABELS, formatMoney } from "./format";
import { isCriticalStock } from "./stock";

export const toInventoryRecord = (
  item: InventoryItem,
  options: InventoryRecordActions,
): RecordView => {
  const critical = isCriticalStock(item);
  const actions: RecordAction[] = [];
  if (options.canAdjust) {
    actions.push({ key: "move", label: "Registrar movimiento", icon: ArrowUpDown, tone: "primary", onSelect: () => options.onOpenMovement(item) });
  }
  if (options.canManage) {
    actions.push(
      { key: "edit", label: "Editar", icon: Pencil, onSelect: () => options.onEdit(item.id) },
      { key: "delete", label: "Eliminar", icon: Trash2, tone: "danger", onSelect: () => options.onRequestDelete(item.id) },
    );
  }
  return {
    id: item.id,
    title: item.name,
    subtitle: [item.sku, KIND_LABELS[item.kind]].filter(Boolean).join(" · "),
    figure: { value: String(item.quantityOnHand), label: "stock", alert: critical },
    amount: formatMoney(item.salePrice),
    badge: critical
      ? {
          label: item.quantityOnHand <= 0 ? "Agotado" : "Por agotarse",
          className: "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400",
        }
      : undefined,
    details: [
      { label: "Existencia", value: item.quantityOnHand },
      { label: "Disponible", value: item.available ?? item.quantityOnHand },
      { label: "Mínimo", value: item.minStock },
      { label: "Precio de venta", value: formatMoney(item.salePrice) },
      ...(options.showCosts
        ? [
            { label: "Costo", value: formatMoney(item.costPrice) },
            { label: "Proveedor", value: options.supplierName(item.supplierId) },
          ]
        : []),
    ],
    actions,
  };
};
