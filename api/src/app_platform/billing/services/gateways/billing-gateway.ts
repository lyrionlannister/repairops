import type { PlanKey } from "../../entities/plan.entity.js";
import type { Subscription } from "../../entities/subscription.entity.js";
import type { WhatsappPackageSize } from "../../constants.js";

export type PublicPlanKey = Exclude<PlanKey, "platform">;
export type BillingInterval = "month" | "year";

export interface CreateBillingCustomerInput {
  email: string;
  name: string;
  tenantPublicId: string;
}

export interface PlanCheckout {
  url: string;
  // false = el plan elegido se aplica después (al confirmarse el pago o en la
  // próxima renovación); BillingService no toca el plan vigente.
  applyPlan: boolean;
}

// Lo que BillingService necesita de una pasarela, sin saber cuál es. Cada
// tenant usa la de su país (Tenant.billingProvider) y nunca se mezclan.
export interface BillingGateway {
  // null = la pasarela no maneja un cliente propio antes del primer pago.
  createCustomer(input: CreateBillingCustomerInput): Promise<string | null>;
  planPrice(planKey: PublicPlanKey, billingInterval: BillingInterval): Promise<string | null>;
  whatsappPackagePrice(size: WhatsappPackageSize): Promise<string | null>;
  createPlanCheckout(
    subscription: Subscription,
    planKey: PublicPlanKey,
    billingInterval: BillingInterval,
    requestHost?: string,
  ): Promise<PlanCheckout>;
  createCustomerPortalSession(subscription: Subscription, requestHost?: string): Promise<string>;
  createWhatsappPackageCheckout(
    subscription: Subscription,
    size: WhatsappPackageSize,
    requestHost?: string,
  ): Promise<string>;
  // Recibe la suscripción con las cantidades nuevas de extras; devuelve los
  // campos de la suscripción que la pasarela haya cambiado.
  syncExtras(
    subscription: Subscription,
  ): Promise<Partial<Pick<Subscription, "stripeExtrasSubscriptionId">>>;
}
