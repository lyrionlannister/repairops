import type { InventoryItem, InventoryItemKind } from "../entities/inventory-item.entity.js";

export interface InventoryFilters {
  branchId: string | null;
  supplierId?: string;
  criticalOnly?: boolean;
  kind?: InventoryItemKind;
  search?: string;
}

// Entidad parcial (no objeto plano): asi la frontera HTTP sabe traducir su id a public_id.
export type InventoryCriticalItem = Pick<InventoryItem, "id" | "publicId" | "name" | "quantityOnHand">;

export interface InventoryStats {
  skuCount: number;
  stockValueAtCost: string;
  criticalCount: number;
  byKind: Record<InventoryItemKind, number>;
  criticalItems: InventoryCriticalItem[];
}
