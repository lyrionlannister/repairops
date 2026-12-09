import { singleton } from "tsyringe";
import { BusinessError } from "../../../../core/http/business-error.js";
import { PlanDao } from "../../daos/plan.dao.js";
import { SubscriptionDao } from "../../daos/subscription.dao.js";
import { WompiPriceDao } from "../../daos/wompi-price.dao.js";
import { WompiPaymentSourceDao } from "../../daos/wompi-payment-source.dao.js";
import type { Subscription } from "../../entities/subscription.entity.js";
import { planPriceKey, whatsappPackPriceKey } from "../../utils/price-keys.js";
import { addDays } from "../../utils/billing-period.js";
import { wompiPaymentReturnUrl, wompiTrialStartedUrl } from "../../utils/checkout-urls.js";
import { TRIAL_PERIOD_DAYS, type WhatsappPackageSize } from "../../constants.js";
import { WompiChargeService } from "../wompi-charge.service.js";
import type { BillingGateway, BillingInterval, PublicPlanKey } from "./billing-gateway.js";

const notYetAvailable = (what: string) =>
  Promise.reject(new BusinessError(`${what} en Colombia todavía no está disponible`, 503));

// Wompi no tiene suscripciones: el periodo, el trial y los cobros los lleva
// RepairOps (ver WompiRenewalService). El trial de Colombia es sin tarjeta.
@singleton()
export class WompiBillingGateway implements BillingGateway {
  constructor(
    private wompiPriceDao: WompiPriceDao,
    private planDao: PlanDao,
    private subscriptionDao: SubscriptionDao,
    private wompiPaymentSourceDao: WompiPaymentSourceDao,
    private wompiChargeService: WompiChargeService,
  ) {}

  createCustomer(): Promise<null> {
    return Promise.resolve(null);
  }

  async planPrice(planKey: PublicPlanKey, billingInterval: BillingInterval): Promise<string | null> {
    const price = await this.wompiPriceDao.findByKey(planPriceKey(planKey, billingInterval));
    return price?.amount ?? null;
  }

  async whatsappPackagePrice(size: WhatsappPackageSize): Promise<string | null> {
    const price = await this.wompiPriceDao.findByKey(whatsappPackPriceKey(size));
    return price?.amount ?? null;
  }

  // Primera vez: trial sin tarjeta. Si el taller ya tuvo trial, el plan se
  // paga de una vez: automático con una fuente Mastercard, si no por Web
  // Checkout. El plan solo queda activo cuando Wompi confirma el pago.
  async createPlanCheckout(
    subscription: Subscription,
    planKey: PublicPlanKey,
    billingInterval: BillingInterval,
  ): Promise<string> {
    const now = new Date();
    if (subscription.trialStartedAt === null) {
      await this.subscriptionDao.update(subscription.id, {
        status: "trialing",
        trialStartedAt: now,
        currentPeriodStart: now,
        currentPeriodEnd: addDays(now, TRIAL_PERIOD_DAYS),
      });
      return wompiTrialStartedUrl();
    }

    const plan = await this.planDao.findByKey(planKey);
    if (!plan) throw new Error(`Plan ${planKey} no existe`);
    const terms = {
      plan,
      billingInterval,
      extraUsers: subscription.extraUsers,
      extraBranches: subscription.extraBranches,
      periodStart: now,
    };
    const source = await this.wompiPaymentSourceDao.findActive();
    if (source?.autoCharge) {
      const charge = await this.wompiChargeService.open(subscription, terms, "auto", source);
      await this.wompiChargeService.chargeSource(charge, source);
      return wompiPaymentReturnUrl();
    }
    const charge = await this.wompiChargeService.open(subscription, terms, "checkout", source);
    return this.wompiChargeService.checkoutUrl(charge, source?.customerEmail ?? null);
  }

  createCustomerPortalSession(): Promise<string> {
    return notYetAvailable("El portal de pagos");
  }

  createWhatsappPackageCheckout(): Promise<string> {
    return notYetAvailable("La compra de paquetes de WhatsApp");
  }

  // Extras se cobran en cada renovación con las cantidades vigentes
  // (WompiChargeService.quote): no hay nada que sincronizar en Wompi.
  syncExtras(): Promise<Record<string, never>> {
    return Promise.resolve({});
  }
}
