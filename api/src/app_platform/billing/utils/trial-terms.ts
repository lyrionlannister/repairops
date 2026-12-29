import type { Subscription } from "../entities/subscription.entity.js";

/**
 * Qué prueba lleva un `subscription.create`, según lo que el taller ya vivió. Con una prueba
 * o un periodo pagado en curso conserva su fin. Si ya tuvo prueba o suscripción, no hay otra.
 * Un objeto vacío significa que le corresponde la del catálogo.
 */
export function trialTerms(
  subscription: Subscription,
  now = new Date(),
): { trialEndsAt?: string; trialDays?: number } {
  const { status, currentPeriodEnd, trialStartedAt, stripeSubscriptionId, statusVersion } =
    subscription;
  if ((status === "trialing" || status === "active") && currentPeriodEnd && currentPeriodEnd > now) {
    return { trialEndsAt: currentPeriodEnd.toISOString() };
  }
  const used =
    trialStartedAt ||
    stripeSubscriptionId ||
    statusVersion ||
    status === "past_due" ||
    status === "canceled";
  return used ? { trialDays: 0 } : {};
}
