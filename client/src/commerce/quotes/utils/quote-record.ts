import { Check, FileText, Pencil, Trash2, Wrench, X } from "lucide-react";
import type { FilterChipOption } from "@common/types/filter-chips";
import type { RecordAction, RecordView } from "@common/types/record-view";
import type { StatusStats } from "@common/types/status-stats";
import type { QuoteRecordActions } from "../types/quote-record-actions";
import type { QuoteStatus } from "../types/quotes";
import type { QuoteListItem } from "../types/quotes-page";
import { STATUS_CONFIG, formatCurrency, formatDate } from "./format";

const FILTERS: Array<{ value: QuoteStatus; label: string }> = [
  { value: "pending", label: "Pendientes" },
  { value: "accepted", label: "Aceptadas" },
  { value: "rejected", label: "Rechazadas" },
];

export const parseQuoteStatus = (value: string | null): QuoteStatus | "all" =>
  FILTERS.find((filter) => filter.value === value)?.value ?? "all";

export const quoteStatusOptions = (
  stats: StatusStats | null,
): Array<FilterChipOption<QuoteStatus | "all">> => [
  { value: "all", label: "Todas", count: stats?.total },
  ...FILTERS.map((filter) => ({
    ...filter,
    count: stats ? (stats.byStatus[filter.value] ?? 0) : undefined,
  })),
];

const actionsFor = (quote: QuoteListItem, options: QuoteRecordActions): RecordAction[] => {
  const path = `/commerce/quotes/${quote.id}`;
  const actions: RecordAction[] = [];
  if (options.canEdit && quote.status === "pending") {
    actions.push(
      { key: "accept", label: "Aceptar", icon: Check, tone: "primary", onSelect: () => options.onStatusChange(quote.id, "accepted") },
      { key: "reject", label: "Rechazar", icon: X, onSelect: () => options.onStatusChange(quote.id, "rejected") },
    );
  }
  if (quote.status === "accepted" && quote.kind === "repair" && quote.repairNoteId) {
    actions.push({ key: "note", label: "Ver nota de reparación", icon: Wrench, tone: "primary", onSelect: () => options.onOpen(`/commerce/repair-notes/${quote.repairNoteId}`) });
  }
  actions.push({ key: "pdf", label: "Ver PDF", icon: FileText, onSelect: () => options.onOpen(`${path}/print`) });
  if (options.canEdit) {
    actions.push({ key: "edit", label: "Editar", icon: Pencil, onSelect: () => options.onOpen(`${path}/edit`) });
  }
  if (options.canDelete) {
    actions.push({ key: "delete", label: "Eliminar", icon: Trash2, tone: "danger", onSelect: () => options.onRequestDelete(quote.id) });
  }
  return actions;
};

export const toQuoteRecord = (quote: QuoteListItem, options: QuoteRecordActions): RecordView => {
  const kind = quote.kind === "repair" ? "Reparación" : "Producto";
  return {
    id: quote.id,
    title: quote.customerName,
    subtitle: `#${quote.quoteNumber} · ${kind}`,
    amount: formatCurrency(Number(quote.totalValue)),
    badge: STATUS_CONFIG[quote.status],
    details: [
      { label: "Teléfono", value: quote.contactNumber || "—" },
      { label: "Tipo", value: kind },
      { label: "Válida hasta", value: formatDate(quote.validUntil) },
      { label: "Total", value: formatCurrency(Number(quote.totalValue)) },
    ],
    actions: actionsFor(quote, options),
  };
};
