import type { FC } from "react";
import { Button } from "@ui/button/button";
import { Loader } from "@ui/loader/loader";
import { challengeHtml, failureMessage } from "../utils/three-ds";
import { ThreeDsFrame } from "./three-ds-frame";
import type { ThreeDsVerificationProps } from "../props/three-ds-verification-props";

export const ThreeDsVerification: FC<ThreeDsVerificationProps> = ({
  attempt,
  timedOut,
  onClose,
}) => {
  const html = timedOut ? null : challengeHtml(attempt);
  const pending = !timedOut && attempt.status === "pending_authentication";
  const approved = attempt.status === "available";

  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-sm font-medium text-gray-800 dark:text-white/90">
            {pending && "Verificando tu tarjeta"}
            {approved && "Tarjeta verificada"}
            {timedOut && "No recibimos la confirmación de tu banco"}
            {!timedOut && !pending && !approved && "No se pudo verificar la tarjeta"}
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {pending &&
              "Tu banco puede pedirte una confirmación. Tienes 5 minutos; no cierres esta página."}
            {approved && "Tu tarjeta quedó registrada para tu suscripción."}
            {timedOut && "Vuelve a esta página en unos minutos o intenta con otra tarjeta."}
            {!timedOut && !pending && !approved && failureMessage(attempt.failureReason)}
          </p>
        </div>
        <img
          src="/images/mastercard-id-check.svg"
          alt="Mastercard ID Check"
          className="h-10 w-auto shrink-0 self-start rounded bg-white px-2 md:self-center"
        />
      </div>

      {pending && !html && (
        <div className="flex justify-center py-8">
          <Loader />
        </div>
      )}
      {html && <ThreeDsFrame key={html} html={html} />}

      {!pending && (
        <Button className="min-h-11 w-full md:min-h-11 md:w-auto md:self-end" onClick={onClose}>
          {approved ? "Continuar" : "Intentar con otra tarjeta"}
        </Button>
      )}
    </section>
  );
};
