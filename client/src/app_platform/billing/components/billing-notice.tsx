import type { FC } from "react";
import { Alert } from "@ui/alert/alert";
import type { BillingNoticeProps } from "../props/billing-notice-props";

/** Estado de las órdenes de cobro de la pantalla. */
export const BillingNotice: FC<BillingNoticeProps> = ({
  progress,
  checkoutUrl,
  message,
  unavailable,
}) => {
  if (unavailable)
    return (
      <Alert
        variant="warning"
        title="Cobros no disponibles"
        message="Los cobros no están disponibles por ahora. Intenta más tarde."
      />
    );
  if (progress === "failed" && message)
    return <Alert variant="error" title="No se pudo completar" message={message} />;
  if (progress === "done" && message)
    return <Alert variant="success" title="Listo" message={message} />;
  if (progress === "processing")
    return (
      <Alert
        variant="info"
        title="Procesando"
        message="Estamos procesando tu solicitud. Esto puede tardar unos segundos."
      />
    );
  if (progress === "timeout")
    return (
      <Alert
        variant="info"
        title="Seguimos procesando"
        message="Seguimos procesando tu solicitud. Vuelve a esta página en unos minutos."
      />
    );
  if (progress === "checkout" && checkoutUrl)
    return (
      <div role="status" className="flex justify-center">
        <a
          href={checkoutUrl}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white shadow-theme-xs hover:bg-brand-600 md:w-auto"
        >
          Ir a pagar
        </a>
      </div>
    );
  return null;
};
