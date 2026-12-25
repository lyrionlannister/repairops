import type { FC } from "react";
import { AlertTriangle } from "lucide-react";
import { formatBillingAmount } from "@/core/common/utils/billing-currency";
import { formatDate } from "../utils/subscription";
import type { WompiPendingPaymentCardProps } from "../props/wompi-pending-payment-card-props";

export const WompiPendingPaymentCard: FC<WompiPendingPaymentCardProps> = ({ pending }) => (
  <div className="flex flex-col gap-4 rounded-2xl border border-warning-300 bg-warning-50 p-5 dark:border-warning-500/40 dark:bg-warning-500/10 md:flex-row md:items-center md:justify-between">
    <div className="flex items-start gap-3">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning-600 dark:text-warning-400" />
      <div>
        <p className="text-sm font-medium text-gray-800 dark:text-white/90">
          Pago pendiente: {formatBillingAmount(pending.amount, pending.currency)}
        </p>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Periodo del {formatDate(pending.periodStart)} al {formatDate(pending.periodEnd)}. Puedes
          pagar con tarjeta, PSE o Nequi.
        </p>
      </div>
    </div>
    <a
      href={pending.checkoutUrl}
      className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs hover:bg-brand-600 md:w-auto"
    >
      Pagar ahora
    </a>
  </div>
);
