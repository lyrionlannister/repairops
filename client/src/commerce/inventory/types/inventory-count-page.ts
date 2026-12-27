import type { InventoryCountRecord } from "./inventory-counts";
export interface LineDraft {
  countedQuantity: string;
  reason: string;
}

export type CountTab = "pending" | "counted" | "all" | "reason";

export type OpenCountLookupStatus = "checking" | "ready" | "failed";

export interface OpenCountLookupResult {
  branchId: string;
  openCount: InventoryCountRecord | null;
  failed: boolean;
}
