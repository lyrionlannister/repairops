import { centsToAmount, lineCents } from "@common/utils/money";
import { useState } from "react";
import type { InventoryItem } from "@commerce/inventory/types/inventory";
import type { OpenLayawayItemInput } from "../types/layaways";
import type { LayawayItemLine } from "../types/layaway-item-lines";

const emptyLine: LayawayItemLine = { inventoryItemId: "", quantity: "1", unitPrice: "" };

export const useLayawayItemLines = () => {
  const [lines, setLines] = useState<LayawayItemLine[]>([{ ...emptyLine }]);

  const updateLine = (index: number, patch: Partial<LayawayItemLine>) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const handleItemChange = (index: number, item: InventoryItem | null) => {
    updateLine(index, { inventoryItemId: item?.id ?? "", unitPrice: item ? String(item.salePrice) : "" });
  };

  const addLine = () => setLines((prev) => [...prev, { ...emptyLine }]);

  const totalValue = Number(
    centsToAmount(lines.reduce((sum, l) => sum + lineCents(l.unitPrice, l.quantity), 0)),
  );

  const buildItemsPayload = (): OpenLayawayItemInput[] =>
    lines
      .filter((l) => l.inventoryItemId && Number(l.quantity) > 0)
      .map((l) => ({
        inventoryItemId: l.inventoryItemId,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
      }));

  return { lines, updateLine, handleItemChange, addLine, totalValue, buildItemsPayload };
};
