import { useState } from "react";
import type { FC } from "react";
import { STATUS_CONFIG } from "@commerce/repair-notes/hooks/use-repair-notes";
import { STATUS_LABELS, formatDay, formatMoney } from "../utils/format";
import { describeDevices } from "@commerce/repair-notes/utils/devices";
import type { CustomerHistoryCardProps } from "../props/customer-history-card-props";
import type { Tab } from "../types/customer-history-card";
import { HistoryTable } from "./history-table";
import { layawaysPath, repairNotePath, salePath } from "../utils/history-links";

export const CustomerHistoryCard: FC<CustomerHistoryCardProps> = ({
  customerName,
  notes,
  sales,
  layaways,
}) => {
  const [tab, setTab] = useState<Tab>("notes");
  const tabs: Array<{ key: Tab; label: string; count: number }> = [
    { key: "notes", label: "Reparaciones", count: notes.length },
    { key: "sales", label: "Ventas", count: sales.length },
    { key: "layaways", label: "Apartados", count: layaways.length },
  ];

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3">
      <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Historial</h3>
      <div className="mt-4 flex gap-1 border-b border-gray-200 dark:border-gray-800" role="tablist">
        {tabs.map(({ key, label, count }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === key
                ? "border-brand-500 text-brand-600 dark:text-brand-400"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
            }`}
          >
            {label} <span className="ml-1 text-xs text-gray-400">{count}</span>
          </button>
        ))}
      </div>

      {tab === "notes" && (
        <HistoryTable
          head={["Folio", "Equipo", "Estado", "Recibido", "Total"]}
          empty="Aún no tiene reparaciones."
          rows={notes.map((n) => ({
            key: n.id,
            href: repairNotePath(n.id),
            title: "Ver nota",
            cells: [
              `#${n.controlNumber}`,
              describeDevices(n.devices),
              <span
                key="s"
                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CONFIG[n.status]?.className ?? ""}`}
              >
                {STATUS_CONFIG[n.status]?.label ?? n.status}
              </span>,
              formatDay(n.receivedAt),
              formatMoney(Number(n.totalValue)),
            ],
          }))}
        />
      )}
      {tab === "sales" && (
        <HistoryTable
          head={["Folio", "Fecha", "Total"]}
          empty="Aún no tiene ventas."
          rows={sales.map((s) => ({
            key: s.id,
            href: salePath(s.saleNumber),
            title: "Ver venta",
            cells: [`#${s.saleNumber}`, formatDay(s.createdAt), formatMoney(Number(s.totalValue))],
          }))}
        />
      )}
      {tab === "layaways" && (
        <HistoryTable
          head={["Estado", "Total", "Anticipo", "Vence"]}
          empty="Aún no tiene apartados."
          rows={layaways.map((l) => ({
            key: l.id,
            href: layawaysPath(customerName),
            title: "Ver apartados",
            cells: [
              STATUS_LABELS[l.status],
              formatMoney(Number(l.totalValue)),
              formatMoney(Number(l.depositAmount)),
              formatDay(l.expiresAt),
            ],
          }))}
        />
      )}
    </div>
  );
};
