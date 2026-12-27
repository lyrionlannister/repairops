import type { InventoryItem } from "./inventory";

export interface InventoryRecordActions {
  showCosts: boolean;
  canManage: boolean;
  canAdjust: boolean;
  supplierName: (supplierId: string | null) => string;
  onOpenMovement: (item: InventoryItem) => void;
  onEdit: (id: string) => void;
  onRequestDelete: (id: string) => void;
}
