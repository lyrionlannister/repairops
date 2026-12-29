import type { SubscriptionStatus } from "../entities/subscription.entity.js";
import type { SubscriptionStatusResult } from "../messaging/payment-results.parsers.js";
import type { BillingNotice } from "./billing-notice.service.js";

export const paymentPendingNotice = (checkoutUrl: string): BillingNotice => ({
  subject: "Tu pago de RepairOps está pendiente",
  message:
    "Tienes un pago de tu plan de RepairOps pendiente. Paga desde el enlace para seguir usando tu taller sin interrupciones.",
  action: { label: "Pagar ahora", url: checkoutUrl },
});

/**
 * El aviso que corresponde a un cambio de estado. Solo hay aviso al pasar a `canceled`: por
 * renovación cancelada o por vencimiento.
 *
 * @param previous Estado antes de aplicar el resultado.
 * @returns `null` si el estado no cambió o el cambio no se avisa.
 */
export function cancellationNotice(
  previous: SubscriptionStatus,
  { status, expired, cancelAtPeriodEnd }: SubscriptionStatusResult,
): BillingNotice | null {
  if (status !== "canceled" || previous === "canceled") return null;
  if (cancelAtPeriodEnd) {
    return {
      subject: "Tu suscripción de RepairOps terminó",
      message:
        "Cancelaste la renovación y tu periodo terminó, así que no hicimos más cobros. Tus datos se conservan; elige un plan cuando quieras volver.",
      action: null,
    };
  }
  if (!expired) return null;
  return {
    subject: "Tu suscripción de RepairOps fue suspendida",
    message:
      "No recibimos el pago de tu periodo y se venció el plazo de gracia. Tu taller queda suspendido hasta que pagues; tus datos se conservan.",
    action: null,
  };
}
