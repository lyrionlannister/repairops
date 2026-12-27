import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { redisClient } from "../../../core/config/redis-client.js";
import { allowSystemScope, runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import { WompiChargeDao } from "../daos/wompi-charge.dao.js";
import { WompiPaymentSourceDao } from "../daos/wompi-payment-source.dao.js";
import type { Subscription } from "../entities/subscription.entity.js";
import type { WompiCharge } from "../entities/wompi-charge.entity.js";
import type { WompiPaymentSource } from "../entities/wompi-payment-source.entity.js";
import {
  WOMPI_AUTO_CHARGE_RETRY_DAYS,
  WOMPI_GRACE_PERIOD_DAYS,
  WOMPI_PENDING_RECONCILE_MINUTES,
  WOMPI_THREE_DS_TIMEOUT_MINUTES,
} from "../constants.js";
import { addDays } from "../utils/billing-period.js";
import { WompiChargeService, type WompiChargeTerms } from "./wompi-charge.service.js";
import { WompiPaymentSourceService } from "./wompi-payment-source.service.js";
import { BillingNoticeService } from "./billing-notice.service.js";

const RUN_EVERY_MS = 60 * 60 * 1000;
// Un poco menos que el intervalo: si dos instancias del API arrancan juntas,
// solo una cobra por ciclo.
const LOCK_TTL_SECONDS = 50 * 60;
const LOCK_KEY = "wompi_renewal_lock";
const RECONCILE_EVERY_MS = 5 * 60 * 1000;
const RECONCILE_LOCK_TTL_SECONDS = 4 * 60;
const RECONCILE_LOCK_KEY = "wompi_reconcile_lock";

// Wompi no tiene suscripciones: este ciclo es la suscripción. Por cada
// tenant de Colombia con el periodo vencido: cobro automático (solo fuentes
// Mastercard, 3RI), reintentos, y si no hay forma automática, un cobro por
// Web Checkout que el dueño paga a mano. Pagos y estados solo cambian por la
// respuesta de Wompi (síncrona, webhook firmado o conciliación).
@singleton()
export class WompiRenewalService {
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private subscriptionDao: SubscriptionDao,
    private wompiChargeDao: WompiChargeDao,
    private wompiPaymentSourceDao: WompiPaymentSourceDao,
    private wompiChargeService: WompiChargeService,
    private billingNoticeService: BillingNoticeService,
    private wompiPaymentSourceService: WompiPaymentSourceService,
  ) {}

  async runDue(now: Date = new Date()): Promise<void> {
    const due = await allowSystemScope(() =>
      this.subscriptionDao.findDueWompiAcrossTenants(now),
    );
    for (const subscription of due) {
      await this.guarded(`renovar la suscripción ${subscription.id}`, () =>
        runWithTenant(subscription.tenantId, () => this.renew(subscription, now)),
      );
    }
  }

  async renew(due: Subscription, now: Date): Promise<void> {
    const open = await this.wompiChargeDao.findOpen(due.id);
    if (!open) {
      const subscription = await this.subscriptionDao.findCurrent();
      if (!subscription?.currentPeriodEnd || subscription.currentPeriodEnd > now) return;
      if (subscription.cancelAtPeriodEnd) {
        await this.endCanceledRenewal(subscription);
        return;
      }
      await this.attempt(subscription, subscription.currentPeriodEnd, now);
    }

    const current = await this.subscriptionDao.findCurrent();
    if (!current?.currentPeriodEnd || current.currentPeriodEnd > now) return;
    await this.applyDelinquency(current, current.currentPeriodEnd, now);
  }

  // Cobros sin respuesta final, enlaces vencidos y desafíos 3DS abandonados,
  // sin importar el estado de la suscripción: un webhook perdido no puede
  // dejar un pago aprobado sin acreditar.
  async reconcileOpen(now: Date = new Date()): Promise<void> {
    const charges = await allowSystemScope(() =>
      this.wompiChargeDao.findStaleOpenAcrossTenants(WOMPI_PENDING_RECONCILE_MINUTES),
    );
    for (const charge of charges) {
      await this.guarded(`conciliar el cobro ${charge.id}`, () =>
        runWithTenant(charge.tenantId, () => this.wompiChargeService.reconcile(charge, now)),
      );
    }
    const sources = await allowSystemScope(() =>
      this.wompiPaymentSourceDao.findStalePendingAcrossTenants(WOMPI_THREE_DS_TIMEOUT_MINUTES),
    );
    for (const source of sources) {
      await this.guarded(`conciliar la tarjeta ${source.id}`, () =>
        runWithTenant(source.tenantId, async () => {
          const { source: resolved, activated } =
            await this.wompiPaymentSourceService.refresh(source);
          if (activated) await this.payDueWithSource(resolved);
        }),
      );
    }
  }

  // Tarjeta nueva con un periodo vencido: se cobra de una vez en lugar de
  // esperar a que el dueño pague el enlace pendiente.
  async payDueWithSource(source: WompiPaymentSource, now: Date = new Date()): Promise<void> {
    if (!source.autoCharge) return;
    const subscription = await this.subscriptionDao.findCurrent();
    if (subscription?.status !== "past_due" || !subscription.currentPeriodEnd) return;
    if (!subscription.plan || !subscription.billingInterval) return;
    const periodStart = subscription.currentPeriodEnd;
    if (periodStart > now) return;

    const open = await this.wompiChargeDao.findOpen(subscription.id);
    if (open?.channel === "auto") return;
    if (open && (await this.wompiChargeService.closeCheckout(open)) !== "closed") return;

    const attempts = await this.wompiChargeDao.findForPeriod(subscription.id, periodStart);
    if (await this.wompiChargeService.recoverLateApproval(attempts)) return;
    await this.chargeAutomatically(subscription, periodStart, source);
  }

  // Enlace de pago del periodo vencido. Si el anterior fue rechazado o venció,
  // abre otro: Wompi no acepta reutilizar una referencia ya usada.
  async openManualPayment(
    subscription: Subscription,
    now: Date = new Date(),
  ): Promise<WompiCharge | null> {
    const periodStart = subscription.currentPeriodEnd!;
    const attempts = await this.wompiChargeDao.findForPeriod(subscription.id, periodStart);
    if (await this.wompiChargeService.recoverLateApproval(attempts)) return null;
    return this.openRenewalCheckout(subscription, periodStart, now);
  }

  private async openRenewalCheckout(
    subscription: Subscription,
    periodStart: Date,
    now: Date,
  ): Promise<WompiCharge | null> {
    return this.wompiChargeService.openCheckout(
      subscription,
      this.renewalTerms(subscription, periodStart),
      await this.wompiPaymentSourceDao.findActive(),
      now,
      addDays(periodStart, WOMPI_GRACE_PERIOD_DAYS),
    );
  }

  private renewalTerms(subscription: Subscription, periodStart: Date): WompiChargeTerms {
    return {
      plan: subscription.pendingPlan ?? subscription.plan!,
      billingInterval: subscription.pendingBillingInterval ?? subscription.billingInterval!,
      extraUsers: subscription.extraUsers,
      extraBranches: subscription.extraBranches,
      periodStart,
    };
  }

  private async chargeAutomatically(
    subscription: Subscription,
    periodStart: Date,
    source: WompiPaymentSource,
  ): Promise<void> {
    const charge = await this.wompiChargeService.open(
      subscription,
      this.renewalTerms(subscription, periodStart),
      "auto",
      source,
    );
    if (charge) await this.wompiChargeService.chargeSource(charge, source);
  }

  private async attempt(subscription: Subscription, periodStart: Date, now: Date): Promise<void> {
    const attempts = await this.wompiChargeDao.findForPeriod(subscription.id, periodStart);
    const source = await this.wompiPaymentSourceDao.findActive();
    const autoAttempts = attempts.filter((charge) => charge.channel === "auto").length;
    const nextRetryDay = WOMPI_AUTO_CHARGE_RETRY_DAYS[autoAttempts];
    // Con un enlace ya enviado, el periodo sigue por pago manual.
    const manual = attempts.some((charge) => charge.channel === "checkout");
    const automatic = !manual && source?.autoCharge === true && nextRetryDay !== undefined;
    if (automatic && now < addDays(periodStart, nextRetryDay)) return;
    if (await this.wompiChargeService.recoverLateApproval(attempts)) return;

    if (automatic) {
      await this.chargeAutomatically(subscription, periodStart, source);
      return;
    }

    if (now > addDays(periodStart, WOMPI_GRACE_PERIOD_DAYS) && manual) return;
    const charge = await this.openRenewalCheckout(subscription, periodStart, now);
    if (!charge) return;
    await this.billingNoticeService.notifyOwners({
      subject: "Tu pago de RepairOps está pendiente",
      message:
        "Tu periodo de RepairOps terminó y no pudimos cobrarlo automáticamente. Paga desde el enlace para seguir usando tu taller sin interrupciones.",
      action: {
        label: "Pagar ahora",
        url: this.wompiChargeService.checkoutUrl(charge, source?.customerEmail ?? null),
      },
    });
  }

  private async endCanceledRenewal(subscription: Subscription): Promise<void> {
    await this.subscriptionDao.update(subscription.id, {
      status: "canceled",
      cancelAtPeriodEnd: false,
      pendingPlanId: null,
      pendingBillingInterval: null,
    });
    await this.billingNoticeService.notifyOwners({
      subject: "Tu suscripción de RepairOps terminó",
      message:
        "Cancelaste la renovación y tu periodo terminó, así que no hicimos más cobros. Tus datos se conservan; elige un plan cuando quieras volver.",
      action: null,
    });
  }

  private async applyDelinquency(subscription: Subscription, periodStart: Date, now: Date) {
    if (now > addDays(periodStart, WOMPI_GRACE_PERIOD_DAYS)) {
      if (subscription.status === "canceled") return;
      await this.subscriptionDao.update(subscription.id, { status: "canceled" });
      await this.billingNoticeService.notifyOwners({
        subject: "Tu suscripción de RepairOps fue suspendida",
        message:
          "No recibimos el pago de tu periodo y se venció el plazo de gracia. Tu taller queda suspendido hasta que pagues; tus datos se conservan.",
        action: null,
      });
      return;
    }
    if (subscription.status === "trialing" || subscription.status === "active") {
      await this.subscriptionDao.update(subscription.id, { status: "past_due" });
    }
  }

  private async guarded(task: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      logger.error(`Ciclo Wompi: no se pudo ${task}`, error);
    }
  }

  start(): void {
    if (this.timers.length > 0) return;
    this.schedule(LOCK_KEY, LOCK_TTL_SECONDS, RUN_EVERY_MS, () => this.runDue());
    this.schedule(RECONCILE_LOCK_KEY, RECONCILE_LOCK_TTL_SECONDS, RECONCILE_EVERY_MS, () =>
      this.reconcileOpen(),
    );
  }

  private schedule(
    lockKey: string,
    lockTtlSeconds: number,
    everyMs: number,
    task: () => Promise<void>,
  ): void {
    const run = (): Promise<void> =>
      this.guarded("correr el ciclo", async () => {
        const acquired = await redisClient.set(lockKey, "1", "EX", lockTtlSeconds, "NX");
        if (acquired === "OK") await task();
      });
    void run();
    const timer = setInterval(() => void run(), everyMs);
    timer.unref();
    this.timers.push(timer);
  }
}
