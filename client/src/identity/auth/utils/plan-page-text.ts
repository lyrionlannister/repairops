import type { PlanSummary } from "../../../app_platform/billing/types/plan";
import { isSettled } from "../../../app_platform/billing/utils/billing-progress";
import type { CurrentPlan } from "../types/onboarding-plan";

export const planPageText = (
  changingPlan: boolean,
  status: CurrentPlan["status"] | null,
): string => {
  if (!changingPlan)
    return "14 días de prueba, cancela cuando quieras. Se te pedirá tu tarjeta, pero no se cobra nada hasta que termine el periodo de prueba.";
  return status === "trialing" || status === "active"
    ? "El plan nuevo se aplica y se cobra en tu próxima renovación. Hoy no pagas nada."
    : "Paga el plan que elijas para recuperar el acceso. Se activa cuando se confirme el pago.";
};

/** Un alta no termina hasta que la suscripción deja de estar incompleta o hay algo que pagar. */
export const isPlanSettled =
  (changingPlan: boolean) =>
  (plan: PlanSummary): boolean =>
    isSettled(plan) &&
    (changingPlan || plan.checkoutUrl !== null || plan.status !== "incomplete");

/** Destino al terminar de procesarse un plan sin nada que pagar. */
export const afterPlanSelected = (changingPlan: boolean, plan: PlanSummary): string => {
  if (changingPlan && plan.pendingPlan) return "/platform/subscription?plan=scheduled";
  if (!changingPlan && plan.status === "trialing") return "/platform/subscription?trial=started";
  return "/platform/subscription";
};
