import type { BillingGoal, PollOutcome } from "../types/billing-action";
import type { PendingCharge, PlanSummary } from "../types/plan";

export const GENERIC_FAILURE = "No se pudo completar, intenta de nuevo";

const FAILURES: Record<string, string> = {
  CHARGE_IN_PROGRESS: "Ya hay un cobro en curso. Espera a que termine.",
  DUPLICATE_SUBSCRIPTION: "Ya tienes una suscripción a ese plan.",
  IDEMPOTENCY_CONFLICT: "La solicitud ya se había enviado con otros datos. Intenta de nuevo.",
  INVALID_REQUEST: "Los datos no son válidos. Revisa tus datos de facturación.",
  NOTHING_DUE: "No hay ningún pago pendiente.",
  REQUEST_FAILED: "No se pudo enviar la solicitud de cobro. Intenta de nuevo.",
  SUBSCRIPTION_CANCELED: "Tu suscripción está cancelada. Elige un plan de nuevo.",
};

/**
 * Decide, con cada plan consultado, cómo va una orden. Falla si aparece un rechazo que no
 * estaba antes de pedirla, o si dos consultas seguidas ya no muestran nada en proceso y lo
 * pedido no ocurrió.
 *
 * @param before Plan anterior a la orden; sin él se toma la primera consulta.
 */
export const judgeFor = (goal: BillingGoal, before: PlanSummary | null) => {
  let baseline = before;
  let idle = 0;

  return (plan: PlanSummary): PollOutcome | null => {
    baseline ??= plan;
    const { lastFailure, lastCharge, pendingCharges, processing } = plan;
    if (lastFailure && lastFailure.at !== baseline.lastFailure?.at) {
      return { status: "failed", message: FAILURES[lastFailure.code] ?? GENERIC_FAILURE };
    }

    const known = new Set(baseline.pendingCharges.map(({ chargeId }) => chargeId));
    const isNew = ({ chargeId }: PendingCharge) => !known.has(chargeId);
    const offer = pendingCharges.find((charge) => {
      if (goal.kind === "purchase")
        return charge.kind !== "subscription" && charge.itemCode === goal.itemCode && isNew(charge);
      if (goal.kind === "resume") return isNew(charge);
      return charge.kind === "subscription" && Boolean(goal.offers?.(charge));
    });
    if (offer) return { status: "checkout", url: offer.checkoutUrl, plan };

    if (goal.kind === "subscription" && goal.isMet(plan))
      return { status: "done", message: null, plan };
    if (goal.kind === "resume" && !processing) return { status: "done", message: null, plan };
    if (
      goal.kind === "purchase" &&
      lastCharge?.itemCode === goal.itemCode &&
      lastCharge.occurredAt !== baseline.lastCharge?.occurredAt &&
      lastCharge.status !== "pending"
    ) {
      return lastCharge.status === "approved"
        ? { status: "done", message: "Compra aplicada", plan }
        : { status: "failed", message: lastCharge.failureReason ?? GENERIC_FAILURE };
    }

    idle = processing ? 0 : idle + 1;
    return idle < 2 ? null : { status: "failed", message: GENERIC_FAILURE };
  };
};

const isLive = ({ status }: PlanSummary): boolean => status === "active" || status === "trialing";

/** El plan pedido quedó vigente o programado para la renovación. */
export const planGoal = (planKey: string, interval: "month" | "year"): BillingGoal => ({
  kind: "subscription",
  offers: ({ itemCode }) => itemCode === `${planKey}-${interval}`,
  isMet: (plan) =>
    isLive(plan) &&
    ((plan.plan?.key === planKey && plan.billingInterval === interval) ||
      (plan.pendingPlan?.key === planKey && plan.pendingPlan.billingInterval === interval)),
});

export const payGoal: BillingGoal = {
  kind: "subscription",
  offers: () => true,
  isMet: ({ status }) => status === "active",
};

export const cancelGoal: BillingGoal = {
  kind: "subscription",
  isMet: (plan) => plan.cancelAtPeriodEnd || plan.status === "canceled",
};

export const resumeRenewalGoal: BillingGoal = {
  kind: "subscription",
  isMet: (plan) => !plan.cancelAtPeriodEnd,
};
