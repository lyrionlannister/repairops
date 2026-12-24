import { Link } from "react-router";
import { QUOTE_STATUS_LABEL, formatCurrency } from "../utils/format";
import { quotePath } from "@commerce/customers/utils/history-links";
import type { QuoteCustomerHistoryPanelProps } from "../props/quote-customer-history-panel-props";

export const QuoteCustomerHistoryPanel: React.FC<QuoteCustomerHistoryPanelProps> = ({
  otherQuotes,
}) => (
  <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3">
    <p className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
      Historial del cliente
    </p>
    {otherQuotes.length === 0 ? (
      <p className="text-sm text-gray-400">Sin historial previo.</p>
    ) : (
      <div className="custom-scrollbar -mx-2 max-h-80 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
        {otherQuotes.map((q) => (
          <Link
            key={q.id}
            to={quotePath(q.id)}
            title="Ver cotización"
            className="flex w-full items-center justify-between gap-3 px-2 py-2.5 text-left text-sm transition-colors hover:bg-gray-50 focus:bg-gray-50 focus:outline-hidden dark:hover:bg-white/3 dark:focus:bg-white/3"
          >
            <span className="text-gray-700 dark:text-gray-300">{QUOTE_STATUS_LABEL[q.status]}</span>
            <span className="font-medium text-gray-800 dark:text-white/90">
              {formatCurrency(q.totalValue)}
            </span>
          </Link>
        ))}
      </div>
    )}
  </div>
);
