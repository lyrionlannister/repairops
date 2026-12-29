import { inject, singleton } from "tsyringe";
import { logger } from "../../../core/logging/logger.js";
import { WhatsappMessagePackageDao } from "../../../messaging/whatsapp/daos/whatsapp-message-package.dao.js";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
import { BillingChargeDao } from "../daos/billing-charge.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { BillingCharge } from "../entities/billing-charge.entity.js";
import type { Subscription } from "../entities/subscription.entity.js";
import type { InboundMessage } from "../messaging/messaging.types.js";
import type { ChargeResult } from "../messaging/payment-results.parsers.js";
import { CHARGE_APPLIED_HOOK, type ChargeAppliedHook } from "./charge-applied.hook.js";

const WHATSAPP_PACKAGE = /^whatsapp-(\d+)$/;

/**
 * Registra el resultado de un cobro del taller activo y aplica lo comprado. Exige una
 * transacción en curso: la fila del cobro queda bloqueada hasta confirmarla.
 */
@singleton()
export class ChargeResultService {
  constructor(
    private accounts: BillingAccountDao,
    private charges: BillingChargeDao,
    private subscriptions: SubscriptionDao,
    private packages: WhatsappMessagePackageDao,
    @inject(CHARGE_APPLIED_HOOK) private appliedHook: ChargeAppliedHook,
  ) {}

  /**
   * Un cobro aprobado no vuelve atrás y un resultado anterior al guardado se ignora. Lo
   * comprado se acredita una sola vez por cobro. Uno registrado en otro taller no se aplica.
   */
  async apply(result: ChargeResult, { messageId, type }: InboundMessage): Promise<void> {
    const fields = this.fieldsOf(result);
    const charge = await this.charges.lockOrCreate(fields);
    if (!charge) {
      logger.error("El cobro pertenece a otro taller, se descarta", {
        messageId,
        type,
        chargeId: result.chargeId,
      });
      return;
    }
    if (this.isOutdated(charge, result)) return;
    await this.charges.update(charge.id, fields);
    await this.updateCheckout(result);
    if (result.type !== "charge.approved" || charge.appliedAt) return;

    await this.credit(result);
    await this.advancePeriod(result);
    const applied = await this.charges.update(charge.id, { appliedAt: new Date() });
    await this.appliedHook.onApplied(applied!);
  }

  private fieldsOf(result: ChargeResult): Partial<BillingCharge> & { chargeId: string } {
    const {
      type: _type,
      customerId: _customerId,
      checkoutUrl: _checkoutUrl,
      expiresAt: _expiresAt,
      ...fields
    } = result;
    return fields;
  }

  /** Una aprobación gana a cualquier otro estado, sin importar su fecha. */
  private isOutdated(charge: BillingCharge, result: ChargeResult): boolean {
    if (result.type === "charge.approved") return false;
    return charge.status === "approved" || result.occurredAt < charge.occurredAt;
  }

  /** La cuenta guarda el enlace por pagar; solo lo borra el cobro al que pertenece. */
  private async updateCheckout(result: ChargeResult): Promise<void> {
    const account = await this.accounts.lockOrCreate();
    if (result.type === "charge.payment_required") {
      await this.accounts.update(account.id, {
        checkoutUrl: result.checkoutUrl,
        checkoutExpiresAt: result.expiresAt,
      });
    } else if (result.checkoutUrl && account.checkoutUrl === result.checkoutUrl) {
      await this.accounts.update(account.id, { checkoutUrl: null, checkoutExpiresAt: null });
    }
  }

  /** Un cobro de suscripción mueve el periodo vigente solo hacia adelante. */
  private async advancePeriod({
    chargeType,
    periodStartsAt,
    periodEndsAt,
  }: ChargeResult): Promise<void> {
    if (chargeType !== "subscription" || !periodStartsAt || !periodEndsAt) return;
    const subscription = await this.lockSubscription();
    const current = subscription.currentPeriodStart;
    if (current && periodStartsAt <= current) return;
    await this.subscriptions.update(subscription.id, {
      currentPeriodStart: periodStartsAt,
      currentPeriodEnd: periodEndsAt,
    });
  }

  private async lockSubscription(): Promise<Subscription> {
    const subscription = await this.subscriptions.lockCurrent();
    if (!subscription) throw new Error("El taller no tiene suscripción donde aplicar el cobro");
    return subscription;
  }

  private async credit({ itemCode, quantity, amount, chargeId }: ChargeResult): Promise<void> {
    const messages = WHATSAPP_PACKAGE.exec(itemCode)?.[1];
    if (messages) {
      await this.packages.create({
        chargeId,
        messagesGranted: Number(messages) * quantity,
        amountPaid: amount,
      });
      return;
    }
    if (itemCode !== "extra-user" && itemCode !== "extra-branch") return;

    const subscription = await this.lockSubscription();
    await this.subscriptions.update(
      subscription.id,
      itemCode === "extra-user"
        ? { extraUsers: subscription.extraUsers + quantity }
        : { extraBranches: subscription.extraBranches + quantity },
    );
    logger.info("Extra acreditado", { chargeId, itemCode, quantity });
  }
}
