import type { FC } from "react";
import { AlertTriangle } from "lucide-react";
import { formatBillingAmount } from "@common/utils/billing-currency";
import { formatDate } from "../utils/subscription";
import type { PendingCharge } from "../types/plan";
import type { PendingPaymentCardProps } from "../props/pending-payment-card-props";

const TITLES: Record<PendingCharge["kind"], string> = {
  subscription: "Pago de tu suscripción pendiente",
  extra: "Pago de extras pendiente",
  whatsapp: "Pago de paquete de WhatsApp pendiente",
};

export const PendingPaymentCard: FC<PendingPaymentCardProps> = ({ charge }) => (
  <div className="flex flex-col gap-4 rounded-2xl border border-warning-300 bg-warning-50 p-5 dark:border-warning-500/40 dark:bg-warning-500/10 md:flex-row md:items-center md:justify-between">
    <div className="flex items-start gap-3">
      <AlertTriangle
        aria-hidden
        className="mt-0.5 size-5 shrink-0 text-warning-600 dark:text-warning-400"
      />
      <div>
        <p className="text-sm font-medium text-gray-800 dark:text-white/90">
          {TITLES[charge.kind]}: {formatBillingAmount(charge.amount, charge.currency)}
        </p>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          {charge.periodStart &&
            charge.periodEnd &&
            `Periodo del ${formatDate(charge.periodStart)} al ${formatDate(charge.periodEnd)}. `}
          {charge.currency === "COP" && "Puedes pagar con tarjeta, PSE o Nequi."}
        </p>
      </div>
    </div>
    <a
      href={charge.checkoutUrl}
      className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs hover:bg-brand-600 md:w-auto"
    >
      Pagar ahora
    </a>
  </div>
);
