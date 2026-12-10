import { Link } from "react-router";
import { STATUS_CONFIG } from "../hooks/use-repair-notes";
import { formatCurrency, formatDate } from "../utils/format";
import { repairNotePath } from "@commerce/customers/utils/history-links";
import type { RepairNoteCustomerHistoryPanelProps } from "../props/repair-note-customer-history-panel-props";

export const RepairNoteCustomerHistoryPanel: React.FC<RepairNoteCustomerHistoryPanelProps> = ({
  otherNotes,
}) => (
  <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3">
    <p className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
      Historial del cliente
    </p>
    {otherNotes.length === 0 ? (
      <p className="text-sm text-gray-400">Sin historial previo.</p>
    ) : (
      <div className="custom-scrollbar -mx-2 max-h-80 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
        {otherNotes.map((n) => (
          <Link
            key={n.id}
            to={repairNotePath(n.id)}
            title="Ver nota"
            className="flex w-full items-center justify-between gap-3 px-2 py-2.5 text-left text-sm transition-colors hover:bg-gray-50 focus:bg-gray-50 focus:outline-hidden dark:hover:bg-white/3 dark:focus:bg-white/3"
          >
            <div>
              <p className="text-gray-700 dark:text-gray-300">{n.devicesLabel}</p>
              <p className="text-xs text-gray-400">
                {STATUS_CONFIG[n.status].label} · {formatDate(n.receivedAt)}
              </p>
            </div>
            <span className="font-medium text-gray-800 dark:text-white/90">
              {formatCurrency(n.totalValue)}
            </span>
          </Link>
        ))}
      </div>
    )}
  </div>
);
