import type { InventoryItemKind } from "./inventory";

export interface InventoryCriticalItem {
  id: string;
  name: string;
  quantityOnHand: number;
}

export interface InventoryStats {
  skuCount: number;
  stockValueAtCost: string;
  criticalCount: number;
  byKind: Record<InventoryItemKind, number>;
  criticalItems: InventoryCriticalItem[];
}

export interface SaleStats {
  count: number;
  total: string;
}

export type SalePeriod = "today" | "week" | "month";

export type SalePeriodFilter = SalePeriod | "all";
