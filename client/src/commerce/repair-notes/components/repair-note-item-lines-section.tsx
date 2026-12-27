import type { FC } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { InventoryItemSelect } from "@commerce/inventory/components/inventory-item-select";
import { SectionTitle } from "./section-title";
import type { RepairNoteItemLinesSectionProps } from "../props/repair-note-item-lines-section-props";

export const RepairNoteItemLinesSection: FC<RepairNoteItemLinesSectionProps> = ({
  itemLines,
  branchId,
  saving,
  onItemChange,
  onLineChange,
  onAddLine,
  onRemoveLine,
}) => (
  <div className="rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3 space-y-4">
    <SectionTitle>Productos usados</SectionTitle>
    <p className="text-xs text-gray-500 dark:text-gray-400">
      Accesorios o refacciones del inventario usados en esta reparación; se descuentan del stock solos.
    </p>
    <div className="space-y-3">
      {itemLines.map((line, index) => (
        <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <InventoryItemSelect
              value={line.inventoryItemId}
              onSelect={(item) => onItemChange(index, item)}
              branchId={branchId}
              disabled={saving}
            />
          </div>
          <div className="w-full sm:w-24">
            <Input
              type="number"
              placeholder="Cant."
              ariaLabel="Cantidad"
              value={line.quantity}
              onChange={(e) => onLineChange(index, { quantity: e.target.value })}
              disabled={saving}
            />
          </div>
          <div className="w-full sm:w-32">
            <Input
              type="number"
              placeholder="Precio"
              ariaLabel="Precio unitario"
              value={line.unitPrice}
              onChange={(e) => onLineChange(index, { unitPrice: e.target.value })}
              disabled={saving}
            />
          </div>
          <button
            type="button"
            onClick={() => onRemoveLine(index)}
            disabled={saving}
            aria-label="Quitar producto"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={onAddLine} disabled={saving}>
        <Plus className="mr-1.5 size-4" />
        Agregar producto
      </Button>
    </div>
  </div>
);
