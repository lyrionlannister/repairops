import type { PriceListItem } from "./price-list";

export interface PriceRecordActions {
  onAddToInventory: (item: PriceListItem) => void;
  onEdit: (id: string) => void;
  onRequestDelete: (id: string) => void;
}
