import { logger } from "../../../core/logging/logger.js";
import { randomUUID } from "node:crypto";
import { Decimal } from "decimal.js";
import { singleton } from "tsyringe";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { WompiChargeDao, type FinalWompiChargeStatus } from "../daos/wompi-charge.dao.js";
import { WompiPriceDao } from "../daos/wompi-price.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { Plan, PlanKey } from "../entities/plan.entity.js";
import type { Subscription } from "../entities/subscription.entity.js";
import type { WompiCharge, WompiChargeChannel } from "../entities/wompi-charge.entity.js";
import type { WompiPaymentSource } from "../entities/wompi-payment-source.entity.js";
import { WOMPI_CHECKOUT_TTL_DAYS } from "../constants.js";
import { BillingNoticeService } from "./billing-notice.service.js";
import {
  createSourceTransaction,
  findTransactionsByReference,
  webCheckoutUrl,
  type WompiTransaction,
  type WompiTransactionStatus,
} from "../clients/wompi.client.js";
import {
  EXTRA_BRANCH_PRICE_KEY,
  EXTRA_USER_PRICE_KEY,
  planPriceKey,
} from "../utils/price-keys.js";
import { addBillingInterval, addDays } from "../utils/billing-period.js";
import { wompiPaymentReturnUrl } from "../utils/checkout-urls.js";

export interface WompiChargeTerms {
  plan: Plan;
  billingInterval: "month" | "year";
  extraUsers: number;
  extraBranches: number;
  periodStart: Date;
}

export type CheckoutCloseResult = "closed" | "settled" | "in_progress";

const FINAL_STATUS: Record<Exclude<WompiTransactionStatus, "PENDING">, FinalWompiChargeStatus> = {
  APPROVED: "approved",
  DECLINED: "declined",
  VOIDED: "voided",
  ERROR: "error",
};

export const toFinalChargeStatus = (
  status: WompiTransactionStatus,
): FinalWompiChargeStatus | null => (status === "PENDING" ? null : FINAL_STATUS[status]);

export const toCents = (amount: string): string =>
  new Decimal(amount).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);

@singleton()
export class WompiChargeService {
  constructor(
    private wompiChargeDao: WompiChargeDao,
    private wompiPriceDao: WompiPriceDao,
    private subscriptionDao: SubscriptionDao,
    private billingNoticeService: BillingNoticeService,
  ) {}

  // Extras siempre mensuales (decisión del negocio): en un plan anual no se
  // suman al cobro del año.
  async quote(terms: WompiChargeTerms): Promise<{ baseAmount: string; amount: string }> {
    const lines: Array<{ key: Parameters<WompiPriceDao["findByKey"]>[0]; quantity: number }> = [
      {
        key: planPriceKey(terms.plan.key as Exclude<PlanKey, "platform">, terms.billingInterval),
        quantity: 1,
      },
    ];
    if (terms.billingInterval === "month") {
      lines.push({ key: EXTRA_USER_PRICE_KEY, quantity: terms.extraUsers });
      lines.push({ key: EXTRA_BRANCH_PRICE_KEY, quantity: terms.extraBranches });
    }

    let baseAmount = new Decimal(0);
    let amount = new Decimal(0);
    for (const line of lines.filter((l) => l.quantity > 0)) {
      const price = await this.wompiPriceDao.findByKey(line.key);
      if (!price) throw new Error(`Precio de Wompi no configurado para ${line.key}`);
      baseAmount = baseAmount.plus(new Decimal(price.baseAmount).times(line.quantity));
      amount = amount.plus(new Decimal(price.amount).times(line.quantity));
    }
    return { baseAmount: baseAmount.toFixed(2), amount: amount.toFixed(2) };
  }

  // null = ya hay un cobro abierto o el periodo ya se pagó. El bloqueo ordena dos
  // peticiones simultáneas y UQ_wompi_charges_open las respalda en la base.
  async open(
    subscription: Subscription,
    terms: WompiChargeTerms,
    channel: WompiChargeChannel,
    source: WompiPaymentSource | null,
    expiresAt: Date | null = null,
  ): Promise<WompiCharge | null> {
    const { baseAmount, amount } = await this.quote(terms);
    return runInTransaction(async () => {
      const current = await this.subscriptionDao.lockCurrent();
      const alreadyPaid =
        current?.status === "active" &&
        current.currentPeriodEnd !== null &&
        current.currentPeriodEnd > terms.periodStart;
      if (alreadyPaid || (await this.wompiChargeDao.findOpen(subscription.id))) return null;
      return this.wompiChargeDao.create({
        subscriptionId: subscription.id,
        reference: `ro_${randomUUID()}`,
        channel,
        planId: terms.plan.id,
        billingInterval: terms.billingInterval,
        extraUsers: terms.extraUsers,
        extraBranches: terms.extraBranches,
        periodStart: terms.periodStart,
        periodEnd: addBillingInterval(terms.periodStart, terms.billingInterval),
        baseAmount,
        taxAmount: new Decimal(amount).minus(baseAmount).toFixed(2),
        amount,
        currency: "COP",
        status: "pending",
        paymentSourceId: source?.id ?? null,
        expiresAt,
      });
    });
  }

  // El enlace vive al menos WOMPI_CHECKOUT_TTL_DAYS, o hasta `payableUntil` si
  // es después (fin del plazo de gracia).
  openCheckout(
    subscription: Subscription,
    terms: WompiChargeTerms,
    source: WompiPaymentSource | null,
    now: Date,
    payableUntil: Date = now,
  ): Promise<WompiCharge | null> {
    const minimum = addDays(now, WOMPI_CHECKOUT_TTL_DAYS);
    const expiresAt = payableUntil > minimum ? payableUntil : minimum;
    return this.open(subscription, terms, "checkout", source, expiresAt);
  }

  checkoutUrl(charge: WompiCharge, customerEmail: string | null): string {
    return webCheckoutUrl({
      reference: charge.reference,
      amountInCents: toCents(charge.amount),
      currency: charge.currency,
      redirectUrl: wompiPaymentReturnUrl(),
      customerEmail,
      expiresAt: charge.expiresAt,
    });
  }

  // El cobro ya quedó persistido (open) antes de esta llamada: si Wompi falla
  // o el proceso muere aquí, la conciliación lo busca por su referencia.
  async chargeSource(charge: WompiCharge, source: WompiPaymentSource): Promise<WompiCharge | null> {
    const transaction = await createSourceTransaction({
      reference: charge.reference,
      amountInCents: toCents(charge.amount),
      currency: charge.currency,
      customerEmail: source.customerEmail,
      paymentSourceId: Number(source.wompiSourceId),
    });
    await this.wompiChargeDao.attachTransaction(charge.id, transaction.id);
    return this.settle(charge, transaction);
  }

  // Único punto que resuelve un cobro con lo que dice Wompi. PENDING no
  // resuelve nada. El cobro y la suscripción cambian en la misma transacción:
  // nunca queda un pago aprobado sin plan activo.
  async settle(charge: WompiCharge, transaction: WompiTransaction): Promise<WompiCharge | null> {
    if (
      transaction.reference !== charge.reference ||
      String(transaction.amount_in_cents) !== toCents(charge.amount) ||
      transaction.currency !== charge.currency
    ) {
      logger.error(
        `Transacción de Wompi con referencia, monto o moneda distintos al cobro ${charge.publicId}: se ignora`,
      );
      return null;
    }
    const finalStatus = toFinalChargeStatus(transaction.status);
    if (!finalStatus) return null;

    const result = await runInTransaction(async () => {
      const subscription = await this.subscriptionDao.lockCurrent();
      const settled = await this.wompiChargeDao.settle(charge.id, finalStatus, {
        wompiTransactionId: transaction.id,
        statusMessage: transaction.status_message?.slice(0, 255) ?? null,
      });
      if (!settled) return null;
      const extended =
        finalStatus === "approved" && subscription
          ? await this.applyPayment(subscription, settled)
          : false;
      return { settled, extended };
    });
    if (!result) return null;
    if (result.extended) await this.notifyDuplicatePayment();
    return result.settled;
  }

  // Devuelve true si el periodo ya estaba pagado: Wompi cobró dos veces y el
  // segundo pago se acredita como el periodo siguiente, nunca se pierde.
  private async applyPayment(subscription: Subscription, charge: WompiCharge): Promise<boolean> {
    if (
      subscription.status !== "canceled" &&
      subscription.currentPeriodEnd &&
      (await this.wompiChargeDao.periodAlreadyPaid(charge))
    ) {
      const periodStart = subscription.currentPeriodEnd;
      const periodEnd = addBillingInterval(periodStart, charge.billingInterval);
      await this.wompiChargeDao.update(charge.id, { periodStart, periodEnd });
      await this.subscriptionDao.update(subscription.id, {
        status: "active",
        currentPeriodEnd: periodEnd,
      });
      return true;
    }

    // Suspendido no tuvo servicio: el periodo pagado cuenta desde hoy.
    const periodStart = subscription.status === "canceled" ? new Date() : charge.periodStart;
    const periodEnd = addBillingInterval(periodStart, charge.billingInterval);
    await this.wompiChargeDao.update(charge.id, { periodStart, periodEnd });
    const scheduledChangeApplied =
      subscription.pendingPlanId === charge.planId &&
      subscription.pendingBillingInterval === charge.billingInterval;
    await this.subscriptionDao.update(subscription.id, {
      planId: charge.planId,
      billingInterval: charge.billingInterval,
      status: "active",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      ...(scheduledChangeApplied ? { pendingPlanId: null, pendingBillingInterval: null } : {}),
    });
    return false;
  }

  // Pregunta a Wompi por la referencia antes de decidir: un cobro sin
  // respuesta nunca se da por rechazado (podría haberse aprobado).
  async reconcile(charge: WompiCharge, now: Date): Promise<void> {
    const { approved, inProgress, lastFinal } = await this.lookup(charge);
    if (approved) {
      await this.settle(charge, approved);
      return;
    }
    if (inProgress) return;
    if (lastFinal) {
      await this.settle(charge, lastFinal);
      return;
    }
    if (charge.channel === "auto") {
      await this.closeWithoutPayment(charge, "error", "Wompi no registró la transacción");
    } else if (charge.expiresAt && charge.expiresAt <= now) {
      await this.closeWithoutPayment(charge, "expired", "El enlace de pago venció");
    }
  }

  // Un cobro cerrado sin pago pudo aprobarse después: se revisa antes de
  // volver a cobrar el mismo periodo.
  async recoverLateApproval(attempts: WompiCharge[]): Promise<boolean> {
    for (const charge of attempts) {
      if (charge.status === "approved") continue;
      const { approved, inProgress } = await this.lookup(charge);
      if (inProgress) return true;
      if (approved && (await this.settle(charge, approved))) return true;
    }
    return false;
  }

  async closeCheckout(charge: WompiCharge): Promise<CheckoutCloseResult> {
    const { approved, inProgress } = await this.lookup(charge);
    if (approved) {
      await this.settle(charge, approved);
      return "settled";
    }
    if (inProgress) return "in_progress";
    await this.closeWithoutPayment(charge, "expired", "Reemplazado por otro cobro");
    return "closed";
  }

  private async lookup(charge: WompiCharge) {
    const transactions = await findTransactionsByReference(charge.reference);
    return {
      approved: transactions.find((transaction) => transaction.status === "APPROVED"),
      inProgress: transactions.some((transaction) => transaction.status === "PENDING"),
      lastFinal: transactions.find((transaction) => transaction.status !== "PENDING"),
    };
  }

  private async closeWithoutPayment(
    charge: WompiCharge,
    status: "error" | "expired",
    statusMessage: string,
  ): Promise<void> {
    await this.wompiChargeDao.settle(charge.id, status, { wompiTransactionId: null, statusMessage });
  }

  private async notifyDuplicatePayment(): Promise<void> {
    try {
      await this.billingNoticeService.notifyOwners({
        subject: "Recibimos un pago adicional de RepairOps",
        message:
          "Wompi aprobó un segundo pago de un periodo que ya estaba pagado. Lo acreditamos como tu siguiente periodo. Si prefieres la devolución, escríbenos.",
        action: null,
      });
    } catch (error) {
      logger.error("No se pudo avisar del pago adicional de Wompi", error);
    }
  }
}
