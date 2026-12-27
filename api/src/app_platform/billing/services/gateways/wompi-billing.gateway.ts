import { logger } from "../../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { BusinessError } from "../../../../core/http/business-error.js";
import { PlanDao } from "../../daos/plan.dao.js";
import { SubscriptionDao } from "../../daos/subscription.dao.js";
import { WompiChargeDao } from "../../daos/wompi-charge.dao.js";
import { WompiPriceDao } from "../../daos/wompi-price.dao.js";
import { WompiPaymentSourceDao } from "../../daos/wompi-payment-source.dao.js";
import type { Subscription } from "../../entities/subscription.entity.js";
import { planPriceKey, whatsappPackPriceKey } from "../../utils/price-keys.js";
import { addDays } from "../../utils/billing-period.js";
import {
  wompiPaymentReturnUrl,
  wompiPlanScheduledUrl,
  wompiTrialStartedUrl,
} from "../../utils/checkout-urls.js";
import { TRIAL_PERIOD_DAYS, type WhatsappPackageSize } from "../../constants.js";
import { WompiChargeService, type WompiChargeTerms } from "../wompi-charge.service.js";
import type { WompiCharge } from "../../entities/wompi-charge.entity.js";
import type { WompiPaymentSource } from "../../entities/wompi-payment-source.entity.js";
import type { BillingGateway, BillingInterval, PlanCheckout, PublicPlanKey } from "./billing-gateway.js";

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
    private wompiChargeDao: WompiChargeDao,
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

  // Primera vez: trial sin tarjeta. Con un periodo vigente, el plan nuevo se
  // programa para la próxima renovación. Sin periodo vigente se paga de una
  // vez y el plan solo cambia cuando Wompi confirma el pago.
  async createPlanCheckout(
    subscription: Subscription,
    planKey: PublicPlanKey,
    billingInterval: BillingInterval,
  ): Promise<PlanCheckout> {
    const now = new Date();
    if (subscription.trialStartedAt === null) {
      await this.subscriptionDao.update(subscription.id, {
        status: "trialing",
        trialStartedAt: now,
        currentPeriodStart: now,
        currentPeriodEnd: addDays(now, TRIAL_PERIOD_DAYS),
      });
      return { url: wompiTrialStartedUrl(), applyPlan: true };
    }

    const plan = await this.planDao.findByKey(planKey);
    if (!plan) throw new Error(`Plan ${planKey} no existe`);

    if (subscription.status === "trialing" || subscription.status === "active") {
      await this.schedulePlan(subscription, plan.id, billingInterval);
      return { url: wompiPlanScheduledUrl(), applyPlan: false };
    }

    const url = await this.payNow(
      subscription,
      {
        plan,
        billingInterval,
        extraUsers: subscription.extraUsers,
        extraBranches: subscription.extraBranches,
        // En gracia paga el mismo periodo que cobraría la renovación, para que
        // los dos caminos no acrediten periodos distintos.
        periodStart:
          subscription.status === "past_due" ? (subscription.currentPeriodEnd ?? now) : now,
      },
      now,
    );
    return { url, applyPlan: false };
  }

  private async schedulePlan(
    subscription: Subscription,
    planId: string,
    billingInterval: BillingInterval,
  ): Promise<void> {
    if (subscription.cancelAtPeriodEnd) {
      throw new BusinessError("Reactiva la renovación antes de cambiar de plan", 409);
    }
    const isCurrent =
      subscription.planId === planId && subscription.billingInterval === billingInterval;
    await this.subscriptionDao.update(subscription.id, {
      pendingPlanId: isCurrent ? null : planId,
      pendingBillingInterval: isCurrent ? null : billingInterval,
    });
  }

  private async payNow(
    subscription: Subscription,
    terms: WompiChargeTerms,
    now: Date,
  ): Promise<string> {
    const source = await this.wompiPaymentSourceDao.findActive();
    const checkoutUrl = (charge: WompiCharge) =>
      this.wompiChargeService.checkoutUrl(charge, source?.customerEmail ?? null);

    const open = await this.wompiChargeDao.findOpen(subscription.id);
    if (open?.channel === "auto") return wompiPaymentReturnUrl();
    if (open) {
      const reusable =
        open.planId === terms.plan.id &&
        open.billingInterval === terms.billingInterval &&
        open.extraUsers === terms.extraUsers &&
        open.extraBranches === terms.extraBranches &&
        (!open.expiresAt || open.expiresAt > now);
      if (reusable) return checkoutUrl(open);
      const closed = await this.wompiChargeService.closeCheckout(open);
      if (closed === "settled") return wompiPaymentReturnUrl();
      if (closed === "in_progress") {
        throw new BusinessError("Hay un pago en proceso. Espera la confirmación de Wompi.", 409);
      }
    }
    if (subscription.currentPeriodEnd) {
      const attempts = await this.wompiChargeDao.findForPeriod(
        subscription.id,
        subscription.currentPeriodEnd,
      );
      if (await this.wompiChargeService.recoverLateApproval(attempts)) {
        return wompiPaymentReturnUrl();
      }
    }

    if (source?.autoCharge && !(await this.wasRejected(subscription, terms, source))) {
      return wompiPaymentReturnUrl();
    }
    const charge = await this.wompiChargeService.openCheckout(subscription, terms, source, now);
    return charge ? checkoutUrl(charge) : wompiPaymentReturnUrl();
  }

  // true solo si Wompi rechazó el cobro: sin respuesta o en proceso no se abre
  // otro, lo resuelve la conciliación.
  private async wasRejected(
    subscription: Subscription,
    terms: WompiChargeTerms,
    source: WompiPaymentSource,
  ): Promise<boolean> {
    const charge = await this.wompiChargeService.open(subscription, terms, "auto", source);
    if (!charge) return false;
    try {
      const settled = await this.wompiChargeService.chargeSource(charge, source);
      return settled !== null && settled.status !== "approved";
    } catch (error) {
      logger.error(`Cobro ${charge.publicId} sin respuesta de Wompi, queda en conciliación`, error);
      return false;
    }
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
