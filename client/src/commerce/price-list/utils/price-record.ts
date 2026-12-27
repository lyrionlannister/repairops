import { PackagePlus, Pencil, Trash2 } from "lucide-react";
import type { RecordView } from "@common/types/record-view";
import type { PriceListItem } from "../types/price-list";
import type { PriceRecordActions } from "../types/price-record-actions";
import { formatPrice } from "./format";

export const toPriceRecord = (item: PriceListItem, options: PriceRecordActions): RecordView => ({
  id: item.id,
  title: item.model,
  subtitle: item.supplier?.name ?? "Sin proveedor",
  amount: formatPrice(item.price),
  group: item.brand,
  details: [
    { label: "Marca", value: item.brand },
    { label: "Proveedor", value: item.supplier?.name ?? "—" },
    { label: "Precio", value: formatPrice(item.price) },
  ],
  actions: [
    { key: "inventory", label: "Agregar a inventario", icon: PackagePlus, tone: "primary", onSelect: () => options.onAddToInventory(item) },
    { key: "edit", label: "Editar", icon: Pencil, onSelect: () => options.onEdit(item.id) },
    { key: "delete", label: "Eliminar", icon: Trash2, tone: "danger", onSelect: () => options.onRequestDelete(item.id) },
  ],
});
