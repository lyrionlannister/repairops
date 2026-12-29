import type { FC } from "react";
import { CreditCard } from "lucide-react";
import { Button } from "@ui/button/button";
import { methodExpiry, methodLabel } from "../utils/subscription";
import type { PaymentMethodCardProps } from "../props/payment-method-card-props";

export const PaymentMethodCard: FC<PaymentMethodCardProps> = ({
  method,
  canManage,
  working,
  onEdit,
}) => (
  <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3 md:flex-row md:items-center md:justify-between">
    <div className="flex items-start gap-3">
      <CreditCard aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-500" />
      <div>
        <p className="text-sm font-medium text-gray-800 dark:text-white/90">
          {method ? methodLabel(method) : "Sin método de pago"}
        </p>
        {method && methodExpiry(method) && (
          <p className="text-xs text-gray-500 dark:text-gray-400">{methodExpiry(method)}</p>
        )}
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {!method && "Registra una tarjeta para pagar tu plan."}
          {method?.autoCharge &&
            "Cobro automático activo: renovamos tu plan con esta tarjeta en cada periodo."}
          {method &&
            !method.autoCharge &&
            "Con este medio el cobro no es automático: te avisaremos por correo para pagar cada periodo."}
        </p>
      </div>
    </div>
    {canManage && (
      <Button
        variant="outline"
        className="min-h-11 w-full md:min-h-11 md:w-auto"
        disabled={working}
        onClick={onEdit}
      >
        {working ? "Abriendo..." : method ? "Cambiar tarjeta" : "Registrar tarjeta"}
      </Button>
    )}
  </div>
);
