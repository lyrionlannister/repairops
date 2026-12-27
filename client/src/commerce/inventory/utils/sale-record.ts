import type { FilterChipOption } from "@common/types/filter-chips";
import type { RecordView } from "@common/types/record-view";
import type { SalePeriodFilter } from "../types/inventory-stats";
import type { Sale } from "../types/sales";
import { formatDate, formatMoney } from "./format";

export const SALE_PERIOD_OPTIONS: Array<FilterChipOption<SalePeriodFilter>> = [
  { value: "all", label: "Todas" },
  { value: "today", label: "Hoy" },
  { value: "week", label: "Esta semana" },
  { value: "month", label: "Este mes" },
];

export const parseSalePeriod = (value: string | null): SalePeriodFilter =>
  SALE_PERIOD_OPTIONS.find((option) => option.value === value)?.value ?? "all";

export const toSaleRecord = (sale: Sale): RecordView => ({
  id: sale.id,
  title: sale.customerName ?? "Mostrador",
  subtitle: `#${sale.saleNumber} · ${formatDate(sale.createdAt)}`,
  amount: formatMoney(sale.totalValue),
  details: [
    { label: "Folio", value: `#${sale.saleNumber}` },
    { label: "Fecha", value: formatDate(sale.createdAt) },
    { label: "Subtotal", value: formatMoney(sale.subtotal) },
    { label: "Descuento", value: formatMoney(sale.discountAmount) },
    { label: "Impuesto", value: formatMoney(sale.taxAmount) },
    { label: "Total", value: formatMoney(sale.totalValue) },
  ],
  actions: [],
});
