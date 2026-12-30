import { singleton } from "tsyringe";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
import { BillingChargeDao } from "../daos/billing-charge.dao.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import type { BillingCharge, BillingChargeStatus } from "../entities/billing-charge.entity.js";
import { chargeKind, type ChargeKind } from "../utils/charge-kind.js";
import { PAYMENTS_CODE } from "../utils/payments-code.js";

/** Un cobro por pagar y el enlace donde pagarlo. */
export interface PendingCharge {
  chargeId: string;
  kind: ChargeKind;
  itemCode: string;
  quantity: number;
  amount: string;
  currency: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  checkoutUrl: string;
  expiresAt: Date | null;
}

export interface LastCharge {
  itemCode: string;
  quantity: number;
  status: BillingChargeStatus;
  failureReason: string | null;
  occurredAt: Date;
}

/** La última orden que no prosperó. No lleva el texto de pagos ni del broker. */
export interface LastFailure {
  operation: string;
  code: string;
  at: Date;
}

/** Lo que la pantalla de cobro necesita además del resumen del plan. */
export interface BillingState {
  customerReady: boolean;
  checkoutUrl: string | null;
  processing: boolean;
  pendingCharges: PendingCharge[];
  lastCharge: LastCharge | null;
  lastFailure: LastFailure | null;
}

const toPending = (charge: BillingCharge): PendingCharge => ({
  chargeId: charge.chargeId,
  kind: chargeKind(charge),
  itemCode: charge.itemCode,
  quantity: charge.quantity,
  amount: charge.amount,
  currency: charge.currency,
  periodStart: charge.periodStartsAt,
  periodEnd: charge.periodEndsAt,
  checkoutUrl: charge.checkoutUrl!,
  expiresAt: charge.checkoutExpiresAt,
});

/** Lectura del estado de cobro del taller activo. */
@singleton()
export class BillingStateService {
  constructor(
    private accounts: BillingAccountDao,
    private outbox: BillingOutboxDao,
    private charges: BillingChargeDao,
  ) {}

  async state(now = new Date()): Promise<BillingState> {
    const account = await this.accounts.findOne({});
    const expired = account?.checkoutExpiresAt && account.checkoutExpiresAt <= now;
    return {
      customerReady: Boolean(account?.customerId),
      checkoutUrl: expired ? null : (account?.checkoutUrl ?? null),
      processing:
        (await this.outbox.hasUnresolved("payments")) ||
        (await this.charges.findOne({ status: "pending" })) !== null,
      pendingCharges: (await this.charges.findPayable(now)).map(toPending),
      lastCharge: await this.lastCharge(),
      lastFailure: await this.lastFailure(),
    };
  }

  private async lastCharge(): Promise<LastCharge | null> {
    const charge = await this.charges.findLatestPurchase();
    if (!charge) return null;
    const { itemCode, quantity, status, failureReason, occurredAt } = charge;
    return { itemCode, quantity, status, failureReason, occurredAt };
  }

  private async lastFailure(): Promise<LastFailure | null> {
    const row = await this.outbox.findStandingFailure("payments");
    if (!row) return null;
    const { idempotencyKey, lastError, resolvedAt, createdAt } = row;
    return {
      operation: idempotencyKey.split(":")[0],
      code: lastError && PAYMENTS_CODE.test(lastError) ? lastError : "REQUEST_FAILED",
      at: resolvedAt ?? createdAt,
    };
  }
}
