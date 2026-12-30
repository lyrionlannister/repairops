import type { FC } from "react";
import { Link } from "react-router";
import { Button } from "@ui/button/button";
import { ConfirmModal } from "@ui/modal/confirm-modal";
import { cancelRenewalMessage, renewalSummary } from "../utils/subscription";
import type { RenewalCardProps } from "../props/renewal-card-props";

export const RenewalCard: FC<RenewalCardProps> = ({
  summary,
  paymentUrl,
  confirmingCancel,
  working,
  onPay,
  onResume,
  onAskCancel,
  onDismissCancel,
  onCancel,
}) => {
  const overdue = summary.status === "past_due";
  const renewable = overdue || summary.status === "trialing" || summary.status === "active";

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3">
      <div>
        <h2 className="text-sm font-medium text-gray-800 dark:text-white/90">Renovación</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{renewalSummary(summary)}</p>
      </div>
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap">
        {paymentUrl && (
          <a
            href={paymentUrl}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs hover:bg-brand-600 md:w-auto"
          >
            Pagar ahora
          </a>
        )}
        {overdue && !paymentUrl && (
          <Button className="w-full md:min-h-11 md:w-auto" disabled={working} onClick={onPay}>
            Generar enlace de pago
          </Button>
        )}
        {summary.cancelAtPeriodEnd ? (
          <Button className="w-full md:min-h-11 md:w-auto" disabled={working} onClick={onResume}>
            Reactivar renovación
          </Button>
        ) : (
          <Link
            to="/identity/onboarding/plan"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-white px-4 text-sm text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-200 dark:ring-gray-700 dark:hover:bg-gray-800 md:w-auto"
          >
            {renewable ? "Cambiar de plan" : "Elegir un plan"}
          </Link>
        )}
        {renewable && !summary.cancelAtPeriodEnd && (
          <Button
            variant="outline"
            className="w-full md:min-h-11 md:w-auto"
            disabled={working}
            onClick={onAskCancel}
          >
            Cancelar suscripción
          </Button>
        )}
      </div>
      <ConfirmModal
        isOpen={confirmingCancel}
        title="Cancelar suscripción"
        message={cancelRenewalMessage(summary)}
        confirmLabel="Cancelar suscripción"
        cancelLabel="Volver"
        danger
        loading={working}
        onConfirm={onCancel}
        onClose={onDismissCancel}
      />
    </div>
  );
};
