import { singleton } from "tsyringe";
import { AUDIT_ACTIONS, AuditLogService } from "../../../core/audit/services/audit-log.service.js";
import { resolveClientUrl } from "../../../core/config/client-url.js";
import { hashPayload, idempotencyKeyReused } from "../../../core/database/run-idempotent.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { logger } from "../../../core/logging/logger.js";
import { PaymentsClient } from "../clients/payments.client.js";
import type { WhatsappPackageSize } from "../constants.js";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
import { BillingChargeDao } from "../daos/billing-charge.dao.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import { CatalogDao } from "../daos/catalog.dao.js";
import type { BillingAccount } from "../entities/billing-account.entity.js";
import type { CatalogItem } from "../entities/catalog-item.entity.js";
import type { Subscription } from "../entities/subscription.entity.js";
import { callPayments } from "../utils/payments-errors.js";
import { trialTerms } from "../utils/trial-terms.js";
import { BillingGateService } from "./billing-gate.service.js";
import { FiscalProfileService } from "./fiscal-profile.service.js";

/** Lo que la pantalla de cobro necesita además del resumen del plan. */
export interface BillingState {
  customerReady: boolean;
  checkoutUrl: string | null;
  processing: boolean;
}

export type ExtraKind = "user" | "branch";

type Operation =
  "select-plan" | "select-plan-pay" | "pay" | "cancel" | "resume" | "package" | "extra";

/** Una petición del cliente: su clave y lo que pidió, para reconocer su repetición. */
interface Intent {
  publicId: string;
  key: string;
  operation: Operation;
  request: object;
}

interface Command {
  operation: Operation;
  type: string;
  payload: Record<string, unknown>;
}

const conflict = (message: string, code: string): BusinessError =>
  new BusinessError(message, 409, code);

const keyOf = ({ publicId, key }: Intent, operation: Operation): string =>
  `${operation}:${publicId}:${key}`;

/**
 * Pide a pagos, por el outbox, lo que el taller activo quiere comprar o cambiar. Los ids de
 * pagos salen siempre de la cuenta del taller, nunca de la petición. Repetir una petición con
 * la misma clave no encola nada; con otro contenido responde `IDEMPOTENCY_KEY_REUSED`.
 */
@singleton()
export class BillingCommandsService {
  constructor(
    private gate: BillingGateService,
    private profiles: FiscalProfileService,
    private catalog: CatalogDao,
    private accounts: BillingAccountDao,
    private outbox: BillingOutboxDao,
    private charges: BillingChargeDao,
    private payments: PaymentsClient,
    private auditLog: AuditLogService,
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
    };
  }

  /**
   * Sin suscripción en pagos la crea, o la deja esperando a que exista el cliente. Con una
   * vigente cambia el plan al fin del periodo. Con una vencida cambia el plan y la paga; si
   * pagos ya la canceló, crea otra.
   */
  async selectPlan(
    planKey: string,
    billingInterval: "month" | "year",
    key: string,
  ): Promise<void> {
    const subscription = await this.gate.requireChargeable();
    await this.profiles.require();
    const intent = this.intent(subscription, key, "select-plan", { planKey, billingInterval });
    if (await this.replayed(intent)) return;
    const item = await this.sellable(`${planKey}-${billingInterval}`, subscription);
    const account = await this.accounts.findOne({});
    const subscriptionId = account?.subscriptionId ?? null;
    const lapsed = subscription.status === "past_due" || subscription.status === "canceled";
    const canceledInPayments =
      subscriptionId !== null &&
      subscription.status === "canceled" &&
      (await callPayments(() => this.payments.getSubscription(subscriptionId))).status ===
        "canceled";

    await this.once(intent, async (locked) => {
      if (locked.subscriptionId !== subscriptionId) throw this.inProgress();
      if (subscriptionId === null || canceledInPayments) {
        await this.requestSubscription(intent, locked, subscription, item);
        return;
      }
      if (subscription.status === "incomplete") throw this.inProgress();
      await this.enqueue(intent, {
        operation: "select-plan",
        type: "subscription.change_plan",
        payload: {
          subscriptionId,
          planCode: item.itemCode,
          ...(lapsed ? {} : { proration: "period_end" }),
        },
      });
      if (lapsed) await this.enqueuePay(intent, "select-plan-pay", locked);
    });
    await this.record(AUDIT_ACTIONS.BILLING_PLAN_SELECTED, subscription, {
      planKey,
      billingInterval,
    });
  }

  async payPending(key: string, requestHost?: string): Promise<void> {
    const subscription = await this.gate.requireChargeable();
    await this.profiles.require();
    const intent = this.intent(subscription, key, "pay", {});
    const enqueued = await this.once(intent, (account) =>
      this.enqueuePay(intent, "pay", account, requestHost),
    );
    if (enqueued) await this.record(AUDIT_ACTIONS.BILLING_PAYMENT_REQUESTED, subscription, {});
  }

  async cancelRenewal(key: string): Promise<void> {
    await this.changeRenewal(key, "cancel", AUDIT_ACTIONS.BILLING_RENEWAL_CANCELED, {
      atPeriodEnd: true,
    });
  }

  async resumeRenewal(key: string): Promise<void> {
    await this.changeRenewal(key, "resume", AUDIT_ACTIONS.BILLING_RENEWAL_RESUMED, {});
  }

  async buyWhatsappPackage(
    size: WhatsappPackageSize,
    key: string,
    requestHost?: string,
  ): Promise<void> {
    await this.charge(
      key,
      "package",
      `whatsapp-${size}`,
      1,
      `${resolveClientUrl(requestHost)}/messaging/whatsapp?paquete=comprado`,
      AUDIT_ACTIONS.BILLING_PACKAGE_REQUESTED,
    );
  }

  async buyExtras(
    kind: ExtraKind,
    quantity: number,
    key: string,
    requestHost?: string,
  ): Promise<void> {
    await this.charge(
      key,
      "extra",
      `extra-${kind}`,
      quantity,
      this.returnUrl(requestHost),
      AUDIT_ACTIONS.BILLING_EXTRA_REQUESTED,
    );
  }

  private async charge(
    key: string,
    operation: "package" | "extra",
    itemCode: string,
    quantity: number,
    returnUrl: string,
    action: string,
  ): Promise<void> {
    const subscription = await this.gate.requireChargeable();
    await this.profiles.require();
    const intent = this.intent(subscription, key, operation, { itemCode, quantity });
    if (await this.replayed(intent)) return;
    await this.sellable(itemCode, subscription);
    const enqueued = await this.once(intent, async (account) => {
      if (!account.customerId) {
        throw conflict(
          "Tus datos de cobro todavía se están registrando. Intenta en unos segundos.",
          "CUSTOMER_PENDING",
        );
      }
      await this.enqueue(intent, {
        operation,
        type: "charge.create",
        payload: {
          customerId: account.customerId,
          itemCode,
          quantity,
          channel: "checkout",
          returnUrl,
        },
      });
      await this.forgetCheckout(account);
    });
    if (enqueued) await this.record(action, subscription, { itemCode, quantity });
  }

  private async changeRenewal(
    key: string,
    operation: "cancel" | "resume",
    action: string,
    extra: Record<string, unknown>,
  ): Promise<void> {
    const subscription = await this.gate.requireChargeable();
    const intent = this.intent(subscription, key, operation, {});
    const enqueued = await this.once(intent, async (account) => {
      await this.enqueue(intent, {
        operation,
        type: `subscription.${operation}`,
        payload: { subscriptionId: this.subscriptionIdOf(account), ...extra },
      });
    });
    if (enqueued) await this.record(action, subscription, {});
  }

  /**
   * La cuenta deja de apuntar a la suscripción anterior en la misma transacción, para que el
   * primer estado de la nueva se acepte. Sin cliente en pagos no se encola nada: queda el plan
   * esperando.
   */
  private async requestSubscription(
    intent: Intent,
    account: BillingAccount,
    subscription: Subscription,
    item: CatalogItem,
  ): Promise<void> {
    if (await this.outbox.hasUnresolved("payments", "subscription.create")) {
      throw this.inProgress();
    }
    const terms = trialTerms(subscription);
    if (!account.customerId) {
      await this.accounts.update(account.id, {
        subscriptionId: null,
        pendingPlanCode: item.itemCode,
        pendingTrialEndsAt: terms.trialEndsAt ? new Date(terms.trialEndsAt) : null,
      });
      return;
    }
    await this.enqueue(intent, {
      operation: "select-plan",
      type: "subscription.create",
      payload: {
        customerId: account.customerId,
        planCode: item.itemCode,
        ...(terms.trialEndsAt || terms.trialDays !== undefined
          ? terms
          : { trialDays: item.trialDays }),
      },
    });
    await this.accounts.update(account.id, { subscriptionId: null });
  }

  private async enqueuePay(
    intent: Intent,
    operation: "pay" | "select-plan-pay",
    account: BillingAccount,
    requestHost?: string,
  ): Promise<void> {
    await this.enqueue(intent, {
      operation,
      type: "subscription.pay",
      payload: {
        subscriptionId: this.subscriptionIdOf(account),
        channel: "checkout",
        returnUrl: this.returnUrl(requestHost),
      },
    });
    await this.forgetCheckout(account);
  }

  private returnUrl(requestHost?: string): string {
    return `${resolveClientUrl(requestHost)}/platform/subscription?payment=processing`;
  }

  /** El enlace guardado es de un cobro anterior: no debe ofrecerse para el que se acaba de pedir. */
  private async forgetCheckout(account: BillingAccount): Promise<void> {
    await this.accounts.update(account.id, { checkoutUrl: null, checkoutExpiresAt: null });
  }

  private subscriptionIdOf({ subscriptionId }: BillingAccount): string {
    if (!subscriptionId) {
      throw conflict("El taller todavía no tiene una suscripción activa.", "NO_SUBSCRIPTION");
    }
    return subscriptionId;
  }

  private inProgress(): BusinessError {
    return conflict(
      "Tu suscripción se está procesando. Espera unos segundos e intenta de nuevo.",
      "SUBSCRIPTION_IN_PROGRESS",
    );
  }

  private async sellable(itemCode: string, subscription: Subscription): Promise<CatalogItem> {
    const item = await this.catalog.findItem(itemCode);
    const country = subscription.tenant!.country;
    if (!item?.active || !(await this.catalog.currentPrice(itemCode, country, new Date()))) {
      throw conflict("Este artículo no está a la venta en tu país.", "ITEM_NOT_AVAILABLE");
    }
    return item;
  }

  private intent(
    subscription: Subscription,
    key: string,
    operation: Operation,
    request: object,
  ): Intent {
    return { publicId: subscription.tenant!.publicId, key, operation, request };
  }

  /** @throws {BusinessError} Si la clave ya se usó para pedir otra cosa. */
  private async replayed(intent: Intent): Promise<boolean> {
    const stored = await this.outbox.findByTargetKey("payments", keyOf(intent, intent.operation));
    if (stored && stored.requestHash !== hashPayload(intent.request)) throw idempotencyKeyReused();
    return stored !== null;
  }

  /**
   * Corre `run` con la cuenta del taller bloqueada, de modo que dos peticiones simultáneas van
   * una detrás de otra. No corre si la petición ya se atendió.
   *
   * @returns `false` si era una repetición.
   */
  private once(intent: Intent, run: (account: BillingAccount) => Promise<void>): Promise<boolean> {
    return runInTransaction(async () => {
      const account = await this.accounts.lockOrCreate();
      if (await this.replayed(intent)) return false;
      await run(account);
      return true;
    });
  }

  private async enqueue(intent: Intent, { operation, type, payload }: Command): Promise<void> {
    await this.outbox.enqueue({
      target: "payments",
      type,
      idempotencyKey: keyOf(intent, operation),
      payload,
      requestHash: hashPayload(intent.request),
    });
    logger.info("[cobro] Solicitud a pagos encolada", { type });
  }

  private record(
    action: string,
    subscription: Subscription,
    details: Record<string, unknown>,
  ): Promise<void> {
    return this.auditLog.recordForCurrentActor({
      action,
      entity: "subscription",
      entityId: subscription.tenant!.publicId,
      details,
    });
  }
}
