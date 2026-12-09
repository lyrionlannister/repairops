import { singleton } from "tsyringe";
import { redisClient } from "../../../core/config/redis-client.js";
import { allowSystemScope, runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import { WompiChargeDao } from "../daos/wompi-charge.dao.js";
import { WompiPaymentSourceDao } from "../daos/wompi-payment-source.dao.js";
import type { Subscription } from "../entities/subscription.entity.js";
import type { WompiCharge } from "../entities/wompi-charge.entity.js";
import { findTransactionsByReference } from "../clients/wompi.client.js";
import {
  WOMPI_AUTO_CHARGE_RETRY_DAYS,
  WOMPI_GRACE_PERIOD_DAYS,
  WOMPI_PENDING_RECONCILE_MINUTES,
} from "../constants.js";
import { addDays } from "../utils/billing-period.js";
import { WompiChargeService } from "./wompi-charge.service.js";
import { BillingNoticeService } from "./billing-notice.service.js";

const RUN_EVERY_MS = 60 * 60 * 1000;
// Un poco menos que el intervalo: si dos instancias del API arrancan juntas,
// solo una cobra por ciclo.
const LOCK_TTL_SECONDS = 50 * 60;
const LOCK_KEY = "wompi_renewal_lock";

// Wompi no tiene suscripciones: este ciclo es la suscripción. Por cada
// tenant de Colombia con el periodo vencido: cobro automático (solo fuentes
// Mastercard, 3RI), reintentos, y si no hay forma automática, un cobro por
// Web Checkout que el dueño paga a mano. Pagos y estados solo cambian por la
// respuesta de Wompi (síncrona, webhook firmado o reconciliación).
@singleton()
export class WompiRenewalService {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private subscriptionDao: SubscriptionDao,
    private wompiChargeDao: WompiChargeDao,
    private wompiPaymentSourceDao: WompiPaymentSourceDao,
    private wompiChargeService: WompiChargeService,
    private billingNoticeService: BillingNoticeService,
  ) {}

  async runDue(now: Date = new Date()): Promise<void> {
    const due = await allowSystemScope(() =>
      this.subscriptionDao.findDueWompiAcrossTenants(now),
    );
    for (const subscription of due) {
      try {
        await runWithTenant(subscription.tenantId, () => this.renew(subscription, now));
      } catch (error) {
        console.error(`Ciclo Wompi: falló la renovación de la suscripción ${subscription.id}:`, error);
      }
    }
  }

  async renew(subscription: Subscription, now: Date): Promise<void> {
    const periodStart = subscription.currentPeriodEnd!;
    const stale = await this.wompiChargeDao.findStaleAutoPending(
      subscription.id,
      periodStart,
      WOMPI_PENDING_RECONCILE_MINUTES,
    );
    for (const pending of stale) {
      await this.reconcile(pending);
    }
    const attempts = await this.wompiChargeDao.findForPeriod(subscription.id, periodStart);
    if (attempts.some((charge) => charge.status === "approved")) return;

    if (!attempts.some((charge) => charge.status === "pending")) {
      await this.attempt(subscription, attempts, periodStart, now);
    }

    const current = await this.subscriptionDao.findCurrent();
    if (!current || current.currentPeriodEnd! > now) return;
    await this.applyDelinquency(current, periodStart, now);
  }

  // Antes de reintentar se pregunta a Wompi por la referencia: un cobro sin
  // respuesta nunca se da por rechazado (podría haberse aprobado).
  private async reconcile(charge: WompiCharge): Promise<void> {
    const transactions = await findTransactionsByReference(charge.reference);
    const final = transactions.find((transaction) => transaction.status !== "PENDING");
    if (final) {
      await this.wompiChargeService.settle(charge, final.status, final.id, final.status_message ?? null);
      return;
    }
    if (transactions.length === 0) {
      await this.wompiChargeService.settle(charge, "ERROR", null, "Wompi no registró la transacción");
    }
  }

  private async attempt(
    subscription: Subscription,
    attempts: WompiCharge[],
    periodStart: Date,
    now: Date,
  ): Promise<void> {
    const terms = {
      plan: subscription.plan!,
      billingInterval: subscription.billingInterval!,
      extraUsers: subscription.extraUsers,
      extraBranches: subscription.extraBranches,
      periodStart,
    };
    const source = await this.wompiPaymentSourceDao.findActive();
    const autoAttempts = attempts.filter((charge) => charge.channel === "auto").length;
    const nextRetryDay = WOMPI_AUTO_CHARGE_RETRY_DAYS[autoAttempts];

    if (source?.autoCharge && nextRetryDay !== undefined) {
      if (now < addDays(periodStart, nextRetryDay)) return;
      const charge = await this.wompiChargeService.open(subscription, terms, "auto", source);
      await this.wompiChargeService.chargeSource(charge, source);
      return;
    }

    if (attempts.some((charge) => charge.channel === "checkout")) return;
    const charge = await this.wompiChargeService.open(subscription, terms, "checkout", source);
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

  start(): void {
    if (this.timer) return;
    const run = async (): Promise<void> => {
      try {
        const acquired = await redisClient.set(LOCK_KEY, "1", "EX", LOCK_TTL_SECONDS, "NX");
        if (acquired !== "OK") return;
        await this.runDue();
      } catch (error) {
        console.error("Error en el ciclo de cobro de Wompi:", error);
      }
    };
    void run();
    this.timer = setInterval(() => void run(), RUN_EVERY_MS);
    this.timer.unref();
  }
}
