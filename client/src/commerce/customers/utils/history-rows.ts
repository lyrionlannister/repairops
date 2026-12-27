import { STATUS_CONFIG } from "@commerce/repair-notes/hooks/use-repair-notes";
import type { RepairNoteRecord } from "@commerce/repair-notes/types/repair-notes";
import type { Sale } from "@commerce/inventory/types/sales";
import { describeDevices } from "@commerce/repair-notes/utils/devices";
import type { FilterChipOption } from "@common/types/filter-chips";
import { variants } from "@common/utils/badge-utils";
import type { CustomerTab, HistoryRow } from "../types/customer-history-card";
import type { LayawayRecord } from "../types/layaways";
import { STATUS_COLORS, STATUS_LABELS, formatDay, formatMoney } from "./format";
import { layawaysPath, repairNotePath, salePath } from "./history-links";

export const CUSTOMER_TABS: CustomerTab[] = [
  "notes",
  "debts",
  "payments",
  "sales",
  "layaways",
  "profile",
];

export const parseCustomerTab = (value: string | null): CustomerTab =>
  CUSTOMER_TABS.find((tab) => tab === value) ?? "notes";

export const customerTabOptions = (
  counts: Record<Exclude<CustomerTab, "profile">, number>,
): Array<FilterChipOption<CustomerTab>> => [
  { value: "notes", label: "Equipos", count: counts.notes },
  { value: "debts", label: "Deudas", count: counts.debts },
  { value: "payments", label: "Abonos", count: counts.payments },
  { value: "sales", label: "Ventas", count: counts.sales },
  { value: "layaways", label: "Apartados", count: counts.layaways },
  { value: "profile", label: "Datos y crédito" },
];

export const noteRows = (notes: RepairNoteRecord[]): HistoryRow[] =>
  notes.map((note) => ({
    key: note.id,
    href: repairNotePath(note.id),
    title: describeDevices(note.devices),
    subtitle: `#${note.controlNumber} · ${formatDay(note.receivedAt)}`,
    amount: formatMoney(note.totalValue),
    badge: STATUS_CONFIG[note.status],
  }));

export const saleRows = (sales: Sale[]): HistoryRow[] =>
  sales.map((sale) => ({
    key: sale.id,
    href: salePath(sale.saleNumber),
    title: `Venta #${sale.saleNumber}`,
    subtitle: formatDay(sale.createdAt),
    amount: formatMoney(sale.totalValue),
  }));

export const layawayRows = (layaways: LayawayRecord[], customerName: string): HistoryRow[] =>
  layaways.map((layaway) => ({
    key: layaway.id,
    href: layawaysPath(customerName),
    title: `Anticipo ${formatMoney(layaway.depositAmount)}`,
    subtitle: `Vence ${formatDay(layaway.expiresAt)}`,
    amount: formatMoney(layaway.totalValue),
    badge: {
      label: STATUS_LABELS[layaway.status],
      className: variants.light[STATUS_COLORS[layaway.status]],
    },
  }));
