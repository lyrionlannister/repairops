import type { Customer } from "@commerce/customers/types/customers";
import { repairNotePath, salePath } from "@commerce/customers/utils/history-links";
import type { InventoryItem } from "@commerce/inventory/types/inventory";
import type { Sale } from "@commerce/inventory/types/sales";
import { formatDate, formatMoney } from "@commerce/inventory/utils/format";
import type { RepairNoteRecord } from "@commerce/repair-notes/types/repair-notes";
import { STATUS_CONFIG } from "@commerce/repair-notes/hooks/use-repair-notes";
import { describeDevices } from "@commerce/repair-notes/utils/devices";
import type { SearchHit } from "./types/search-source";

export const toNoteHit = (note: RepairNoteRecord): SearchHit => ({
  id: note.id,
  href: repairNotePath(note.id),
  title: note.customerName,
  subtitle: `#${note.controlNumber} · ${describeDevices(note.devices)}`,
  amount: STATUS_CONFIG[note.status].label,
});

export const toCustomerHit = (customer: Customer): SearchHit => ({
  id: customer.id,
  href: `/commerce/customers/${customer.id}`,
  title: customer.name,
  subtitle: customer.phone || customer.email || "Sin teléfono",
});

export const toInventoryHit = (item: InventoryItem): SearchHit => ({
  id: item.id,
  href: `/commerce/inventory?${new URLSearchParams({ search: item.sku || item.name })}`,
  title: item.name,
  subtitle: [item.sku, `${item.quantityOnHand} en existencia`].filter(Boolean).join(" · "),
  amount: formatMoney(item.salePrice),
});

export const toSaleHit = (sale: Sale): SearchHit => ({
  id: sale.id,
  href: salePath(sale.saleNumber),
  title: sale.customerName ?? "Mostrador",
  subtitle: `#${sale.saleNumber} · ${formatDate(sale.createdAt)}`,
  amount: formatMoney(sale.totalValue),
});
