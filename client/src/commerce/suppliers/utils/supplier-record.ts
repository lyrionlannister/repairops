import { Pencil, Trash2 } from "lucide-react";
import type { RecordView } from "@common/types/record-view";
import type { Supplier } from "../types/suppliers";

export const toSupplierRecord = (
  supplier: Supplier,
  onEdit: (id: string) => void,
  onRequestDelete: (id: string) => void,
): RecordView => ({
  id: supplier.id,
  title: supplier.name,
  subtitle: supplier.phone || "Sin teléfono",
  details: [{ label: "Teléfono", value: supplier.phone || "—" }],
  actions: [
    { key: "edit", label: "Editar", icon: Pencil, tone: "primary", onSelect: () => onEdit(supplier.id) },
    { key: "delete", label: "Eliminar", icon: Trash2, tone: "danger", onSelect: () => onRequestDelete(supplier.id) },
  ],
});
