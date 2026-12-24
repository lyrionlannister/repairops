import type { PageMetaText } from "@common/types/page-meta";
import { inventoryDescription } from "./stock";

export const QUICK_SALE_PAGE_META: PageMetaText = {
  title: "Venta Rápida",
  description: "Venta de mostrador: cada producto descuenta su stock automáticamente.",
};

export const INVENTORY_PAGE_META: PageMetaText = {
  title: "Inventario",
  description: inventoryDescription(0, false, true),
};
