import { randomUUID } from "node:crypto";
import { Decimal } from "decimal.js";
import { singleton } from "tsyringe";
import { WompiChargeDao, type FinalWompiChargeStatus } from "../daos/wompi-charge.dao.js";
import { WompiPriceDao } from "../daos/wompi-price.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { Plan, PlanKey } from "../entities/plan.entity.js";
import type { Subscription } from "../entities/subscription.entity.js";
import type { WompiCharge, WompiChargeChannel } from "../entities/wompi-charge.entity.js";
import type { WompiPaymentSource } from "../entities/wompi-payment-source.entity.js";
import {
  createSourceTransaction,
  webCheckoutUrl,
  type WompiTransactionStatus,
} from "../clients/wompi.client.js";
import {
  EXTRA_BRANCH_PRICE_KEY,
  EXTRA_USER_PRICE_KEY,
  planPriceKey,
} from "../utils/price-keys.js";
import { addBillingInterval } from "../utils/billing-period.js";
import { wompiPaymentReturnUrl } from "../utils/checkout-urls.js";

export interface WompiChargeTerms {
  plan: Plan;
  billingInterval: "month" | "year";
  extraUsers: number;
  extraBranches: number;
  periodStart: Date;
}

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

  async open(
    subscription: Subscription,
    terms: WompiChargeTerms,
    channel: WompiChargeChannel,
    source: WompiPaymentSource | null,
  ): Promise<WompiCharge> {
    const { baseAmount, amount } = await this.quote(terms);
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
    });
  }

  checkoutUrl(charge: WompiCharge, customerEmail: string | null): string {
    return webCheckoutUrl({
      reference: charge.reference,
      amountInCents: toCents(charge.amount),
      currency: charge.currency,
      redirectUrl: wompiPaymentReturnUrl(),
      customerEmail,
    });
  }

  // El cobro ya quedó persistido (open) antes de esta llamada: si Wompi falla
  // o el proceso muere aquí, la reconciliación lo busca por su referencia.
  async chargeSource(charge: WompiCharge, source: WompiPaymentSource): Promise<WompiCharge | null> {
    const transaction = await createSourceTransaction({
      reference: charge.reference,
      amountInCents: toCents(charge.amount),
      currency: charge.currency,
      customerEmail: source.customerEmail,
      paymentSourceId: Number(source.wompiSourceId),
    });
    await this.wompiChargeDao.attachTransaction(charge.id, transaction.id);
    return this.settle(charge, transaction.status, transaction.id, transaction.status_message ?? null);
  }

  // PENDING no resuelve nada: se espera el webhook o la reconciliación.
  async settle(
    charge: WompiCharge,
    status: WompiTransactionStatus,
    wompiTransactionId: string | null,
    statusMessage: string | null,
  ): Promise<WompiCharge | null> {
    const finalStatus = toFinalChargeStatus(status);
    if (!finalStatus) return null;
    const settled = await this.wompiChargeDao.settlePending(charge.id, finalStatus, {
      wompiTransactionId,
      statusMessage: statusMessage?.slice(0, 255) ?? null,
    });
    if (!settled) return null;

    if (finalStatus === "approved") {
      await this.subscriptionDao.update(settled.subscriptionId, {
        planId: settled.planId,
        billingInterval: settled.billingInterval,
        status: "active",
        currentPeriodStart: settled.periodStart,
        currentPeriodEnd: settled.periodEnd,
      });
    }
    return settled;
  }
}
