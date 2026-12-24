import { singleton } from "tsyringe";
import { BusinessError } from "../../../../core/http/business-error.js";
import { StripePriceDao } from "../../daos/stripe-price.dao.js";
import type { Subscription, SubscriptionStatus } from "../../entities/subscription.entity.js";
import {
  createBillingPortalSession,
  createCustomer,
  createOneTimeCheckoutSession,
  createSubscriptionCheckoutSession,
  syncExtrasSubscription,
} from "../../clients/stripe.client.js";
import {
  EXTRA_BRANCH_PRICE_KEY,
  EXTRA_USER_PRICE_KEY,
  planPriceKey,
  whatsappPackPriceKey,
} from "../../utils/price-keys.js";
import {
  portalReturnUrl,
  signupCheckoutUrls,
  whatsappPackageCheckoutUrls,
} from "../../utils/checkout-urls.js";
import { TRIAL_PERIOD_DAYS, type WhatsappPackageSize } from "../../constants.js";
import type {
  BillingGateway,
  BillingInterval,
  CreateBillingCustomerInput,
  PlanCheckout,
  PublicPlanKey,
} from "./billing-gateway.js";

const LIVE_STATUSES = new Set<SubscriptionStatus>(["trialing", "active"]);

@singleton()
export class StripeBillingGateway implements BillingGateway {
  constructor(private stripePriceDao: StripePriceDao) {}

  async createCustomer(input: CreateBillingCustomerInput): Promise<string> {
    const customer = await createCustomer(input);
    return customer.id;
  }

  async planPrice(
    planKey: PublicPlanKey,
    billingInterval: BillingInterval,
  ): Promise<string | null> {
    const price = await this.stripePriceDao.findByKey(planPriceKey(planKey, billingInterval));
    return price?.amount ?? null;
  }

  async whatsappPackagePrice(size: WhatsappPackageSize): Promise<string | null> {
    const price = await this.stripePriceDao.findByKey(whatsappPackPriceKey(size));
    return price?.amount ?? null;
  }

  async createPlanCheckout(
    subscription: Subscription,
    planKey: PublicPlanKey,
    billingInterval: BillingInterval,
    requestHost?: string,
  ): Promise<PlanCheckout> {
    if (!subscription.stripeCustomerId) {
      throw new BusinessError("Falta el Customer de Stripe para este taller");
    }
    // Otro Checkout crearía una segunda Subscription y cobraría las dos.
    if (subscription.stripeSubscriptionId && LIVE_STATUSES.has(subscription.status)) {
      throw new BusinessError(
        "Ya tienes una suscripción. Cambia el plan o el método de pago desde el portal de pagos.",
        409,
      );
    }
    const price = await this.stripePriceDao.findByKey(planPriceKey(planKey, billingInterval));
    if (!price) {
      throw new Error(`Price de Stripe no configurado para ${planKey}/${billingInterval}`);
    }

    const { successUrl, cancelUrl } = signupCheckoutUrls(requestHost);
    // Un stripeSubscriptionId ya asignado significa que este taller ya tuvo un
    // Checkout completado antes (trial consumido), sin importar si después se
    // canceló o quedó con el pago rechazado -- un taller no recibe dos trials
    // por reelegir plan. onSubscriptionDeleted nunca limpia este campo, queda
    // como evidencia permanente de que sí hubo un trial.
    const alreadyHadTrial = subscription.stripeSubscriptionId !== null;
    const session = await createSubscriptionCheckoutSession({
      stripeCustomerId: subscription.stripeCustomerId,
      stripePriceId: price.stripePriceId,
      tenantPublicId: subscription.tenant!.publicId,
      trialPeriodDays: alreadyHadTrial ? undefined : TRIAL_PERIOD_DAYS,
      successUrl,
      cancelUrl,
    });
    return { url: session.url!, applyPlan: true };
  }

  // Sin Customer no hay nada que gestionar en Stripe.
  async createCustomerPortalSession(subscription: Subscription, requestHost?: string): Promise<string> {
    if (!subscription.stripeCustomerId) {
      throw new BusinessError("Este taller todavía no tiene una suscripción en Stripe");
    }
    const session = await createBillingPortalSession({
      stripeCustomerId: subscription.stripeCustomerId,
      returnUrl: portalReturnUrl(requestHost),
    });
    return session.url;
  }

  // One-time, no acumulable: el webhook (checkout.session.completed,
  // mode=payment) la acredita al completarse.
  async createWhatsappPackageCheckout(
    subscription: Subscription,
    size: WhatsappPackageSize,
    requestHost?: string,
  ): Promise<string> {
    if (!subscription.stripeCustomerId) {
      throw new BusinessError("Este taller todavía no tiene método de pago registrado en Stripe");
    }
    const priceKey = whatsappPackPriceKey(size);
    const price = await this.stripePriceDao.findByKey(priceKey);
    if (!price) {
      throw new Error(`Price de Stripe no configurado para el paquete de ${size} mensajes`);
    }

    const { successUrl, cancelUrl } = whatsappPackageCheckoutUrls(requestHost);
    const session = await createOneTimeCheckoutSession({
      stripeCustomerId: subscription.stripeCustomerId,
      stripePriceId: price.stripePriceId,
      tenantPublicId: subscription.tenant!.publicId,
      stripePriceKey: priceKey,
      successUrl,
      cancelUrl,
    });
    return session.url!;
  }

  // Siempre mensual, en una Subscription de Stripe separada de la del plan
  // base -- aunque el plan sea anual (decisión del negocio). Sin Customer
  // (dev sin Stripe todavía) queda como estaba.
  async syncExtras(
    subscription: Subscription,
  ): Promise<Partial<Pick<Subscription, "stripeExtrasSubscriptionId">>> {
    if (!subscription.stripeCustomerId) return {};
    const [extraUserPrice, extraBranchPrice] = await Promise.all([
      this.stripePriceDao.findByKey(EXTRA_USER_PRICE_KEY),
      this.stripePriceDao.findByKey(EXTRA_BRANCH_PRICE_KEY),
    ]);
    if (!extraUserPrice || !extraBranchPrice) {
      throw new Error("Price de Stripe de extras no configurado");
    }
    const stripeSubscription = await syncExtrasSubscription({
      stripeCustomerId: subscription.stripeCustomerId,
      existingStripeSubscriptionId: subscription.stripeExtrasSubscriptionId,
      extraUserPriceId: extraUserPrice.stripePriceId,
      extraBranchPriceId: extraBranchPrice.stripePriceId,
      extraUsers: subscription.extraUsers,
      extraBranches: subscription.extraBranches,
    });
    return { stripeExtrasSubscriptionId: stripeSubscription?.id ?? null };
  }
}
