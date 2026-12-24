import type { CurrentPlan } from "../types/onboarding-plan";

export const planPageText = (
  changingPlan: boolean,
  status: CurrentPlan["status"] | null,
): string => {
  if (!changingPlan)
    return "14 días de prueba, cancela cuando quieras. Se te pedirá tu tarjeta, pero no se cobra nada hasta que termine el periodo de prueba.";
  return status === "trialing" || status === "active"
    ? "El plan nuevo se aplica y se cobra en tu próxima renovación. Hoy no pagas nada."
    : "Paga el plan que elijas para recuperar el acceso. Se activa cuando Wompi confirme el pago.";
};
