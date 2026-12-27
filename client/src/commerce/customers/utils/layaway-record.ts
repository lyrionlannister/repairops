import { Ban, PackageCheck } from "lucide-react";
import type { FilterChipOption } from "@common/types/filter-chips";
import type { RecordView } from "@common/types/record-view";
import type { StatusStats } from "@common/types/status-stats";
import { variants } from "@common/utils/badge-utils";
import type { LayawayRecordActions } from "../types/layaway-record-actions";
import type { LayawayRecord, LayawayStatusFilter } from "../types/layaways";
import {
  LAYAWAY_STATUS_FILTER_OPTIONS,
  STATUS_COLORS,
  STATUS_LABELS,
  daysUntil,
  expiryHint,
  formatDate,
  formatMoney,
} from "./format";

export const parseLayawayStatus = (value: string | null): LayawayStatusFilter =>
  LAYAWAY_STATUS_FILTER_OPTIONS.find((option) => option.value === value)?.value ?? "all";

export const layawayStatusOptions = (
  stats: StatusStats | null,
): Array<FilterChipOption<LayawayStatusFilter>> =>
  LAYAWAY_STATUS_FILTER_OPTIONS.map((option) => ({
    ...option,
    count: stats
      ? option.value === "all"
        ? stats.total
        : (stats.byStatus[option.value] ?? 0)
      : undefined,
  }));

export const toLayawayRecord = (
  layaway: LayawayRecord,
  options: LayawayRecordActions,
): RecordView => {
  const isOpen = layaway.status === "open";
  const due = isOpen ? expiryHint(daysUntil(layaway.expiresAt)) : `venció ${formatDate(layaway.expiresAt)}`;
  return {
    id: layaway.id,
    title: layaway.customerName ?? "Cliente sin nombre",
    subtitle: isOpen || layaway.status === "expired" ? due : `Vencía ${formatDate(layaway.expiresAt)}`,
    amount: formatMoney(layaway.totalValue),
    badge: {
      label: STATUS_LABELS[layaway.status],
      className: variants.light[STATUS_COLORS[layaway.status]],
    },
    details: [
      { label: "Total", value: formatMoney(layaway.totalValue) },
      { label: "Anticipo", value: formatMoney(layaway.depositAmount) },
      { label: "Vence", value: formatDate(layaway.expiresAt) },
    ],
    actions: isOpen
      ? [
          { key: "complete", label: "Completar", icon: PackageCheck, tone: "primary", onSelect: () => options.onComplete(layaway) },
          { key: "cancel", label: "Cancelar apartado", icon: Ban, tone: "danger", onSelect: () => options.onRequestCancel(layaway.id) },
        ]
      : [],
  };
};
