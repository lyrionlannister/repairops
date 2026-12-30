import { randomUUID } from "node:crypto";
import { inject, singleton } from "tsyringe";
import type { Repository } from "typeorm";
import { hashPayload } from "../../../core/database/run-idempotent.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { logger } from "../../../core/logging/logger.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
import { BillingInboxDao } from "../daos/billing-inbox.dao.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import { PlanDao } from "../daos/plan.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { BillingAccount } from "../entities/billing-account.entity.js";
import type { InboundMessage } from "../messaging/messaging.types.js";
import {
  instant,
  InvalidResultError,
  parseCharge,
  parseInvalidRequest,
  parseRegistered,
  parseSubscriptionStatus,
  type ChargeResultType,
  type RegisteredResult,
} from "../messaging/payment-results.parsers.js";
import { trialTerms } from "../utils/trial-terms.js";
import { BillingNoticeService, type BillingNotice } from "./billing-notice.service.js";
import { cancellationNotice, paymentPendingNotice } from "./billing-notices.js";
import { ChargeResultService } from "./charge-result.service.js";

/** Aviso a los dueños de un taller, que se envía cuando el cambio ya está guardado. */
interface PendingNotice {
  tenantId: string;
  notice: BillingNotice;
}

/** Aplica a las tablas de cobro lo que responde e informa el servicio de pagos. */
@singleton()
export class PaymentResultsHandler {
  constructor(
    private inbox: BillingInboxDao,
    private outbox: BillingOutboxDao,
    private accounts: BillingAccountDao,
    private subscriptions: SubscriptionDao,
    private plans: PlanDao,
    @inject(repositoryToken(Tenant)) private tenants: Repository<Tenant>,
    private chargeResults: ChargeResultService,
    private notices: BillingNoticeService,
  ) {}

  /**
   * Todo el efecto de un mensaje va en una transacción junto con su marca de recibido: un
   * `messageId` repetido no hace nada, y si algo falla no queda nada. Un tipo desconocido se
   * ignora. Ya confirmada, avisa a los dueños si cambió algo que deban saber; un aviso que
   * no sale se registra y no hace fallar el mensaje.
   *
   * @throws {InvalidResultError} Si el contenido no cumple el contrato.
   */
  async handle(message: InboundMessage): Promise<void> {
    let pending: PendingNotice | null;
    try {
      pending = await runInTransaction(async () => {
        if (!(await this.inbox.claim(message.messageId, "payments", message.type))) return null;
        return this.dispatch(message);
      });
    } catch (error) {
      if (error instanceof InvalidResultError) {
        logger.error("Resultado de pagos sin aplicar", {
          messageId: message.messageId,
          type: message.type,
          field: error.field,
        });
      }
      throw error;
    }
    if (pending) await this.send(pending, message);
  }

  private async send(
    { tenantId, notice }: PendingNotice,
    { messageId, type }: InboundMessage,
  ): Promise<void> {
    try {
      await runWithTenant(tenantId, () => this.notices.notifyOwners(notice));
    } catch (error) {
      logger.error("No se pudo avisar a los dueños del cobro", { messageId, type }, error);
    }
  }

  private async dispatch(message: InboundMessage): Promise<PendingNotice | null> {
    switch (message.type) {
      case "request.registered":
        await this.registered(message);
        break;
      case "request.invalid":
        await this.invalid(message);
        break;
      case "subscription.status":
        return this.subscriptionStatus(message);
      case "charge.approved":
      case "charge.failed":
      case "charge.expired":
      case "charge.payment_required":
        return this.charge(message.type, message);
      default:
        logger.debug("Resultado de pagos ignorado", { type: message.type });
    }
    return null;
  }

  private async registered(message: InboundMessage): Promise<void> {
    const result = parseRegistered(message.data);
    await this.outbox.resolveAcrossTenants("payments", result.requestId, { status: "sent" });
    if (result.resourceType === "customer") await this.customerRegistered(message, result);
    if (result.resourceType === "subscription") {
      await this.subscriptionRegistered(message, result);
    }
  }

  /**
   * Solo la respuesta a un `subscription.create` cambia la suscripción de la cuenta. El cambio
   * programado se toma de cualquier respuesta sobre la suscripción de la cuenta.
   */
  private async subscriptionRegistered(
    message: InboundMessage,
    result: Extract<RegisteredResult, { resourceType: "subscription" }>,
  ): Promise<void> {
    const found = await this.accountOf(message, result.customerId);
    if (!found) return;
    const request = await this.outbox.findByMessageIdAcrossTenants(result.requestId);
    await runWithTenant(found.tenantId, async () => {
      const account = await this.accounts.lockOrCreate();
      if (request?.type === "subscription.create") {
        await this.accounts.update(account.id, { subscriptionId: result.subscriptionId });
      } else if (account.subscriptionId !== result.subscriptionId) {
        return;
      }
      await this.schedulePlanChange(message, account, result.pendingPlanCode);
    });
  }

  /**
   * Una respuesta anterior a la ya aplicada no cambia nada. Programar el plan que ya rige, o
   * sobre una suscripción cancelada, deja la cuenta sin cambio programado.
   */
  private async schedulePlanChange(
    message: InboundMessage,
    { id, pendingChangeVersion }: BillingAccount,
    planCode: string | null,
  ): Promise<void> {
    const occurredAt = instant(message.occurredAt, "occurredAt");
    if (pendingChangeVersion && occurredAt < pendingChangeVersion) return;
    const subscription = await this.subscriptions.lockCurrent();
    if (!subscription) throw new Error("El taller no tiene suscripción");
    const current = `${subscription.plan?.key}-${subscription.billingInterval}`;
    const moot = subscription.status === "canceled" || planCode === current;
    await this.accounts.update(id, {
      pendingChangePlanCode: moot ? null : planCode,
      pendingChangeVersion: occurredAt,
    });
  }

  /** Guarda el cliente y, si había un plan esperándolo, pide su suscripción. */
  private async customerRegistered(
    message: InboundMessage,
    { customerId, tenantPublicId }: Extract<RegisteredResult, { resourceType: "customer" }>,
  ): Promise<void> {
    const tenant = await this.tenants.findOneBy({ publicId: tenantPublicId });
    if (!tenant) {
      this.discard(message);
      return;
    }
    await runWithTenant(tenant.id, async () => {
      const account = await this.accounts.lockOrCreate();
      await this.accounts.update(account.id, {
        customerId,
        pendingPlanCode: null,
        pendingTrialEndsAt: null,
        ...(account.pendingPlanCode ? { subscriptionId: null } : {}),
      });
      if (account.pendingPlanCode) {
        await this.requestSubscription(tenantPublicId, customerId, account);
      }
    });
  }

  /** Pagos rechaza una prueba ya vencida, así que solo viaja si aún está por cumplirse. */
  private async requestSubscription(
    tenantPublicId: string,
    customerId: string,
    { pendingPlanCode, pendingTrialEndsAt }: BillingAccount,
  ): Promise<void> {
    const subscription = await this.subscriptions.lockCurrent();
    const payload = {
      customerId,
      planCode: pendingPlanCode,
      ...(pendingTrialEndsAt && pendingTrialEndsAt > new Date()
        ? { trialEndsAt: pendingTrialEndsAt.toISOString() }
        : subscription && trialTerms(subscription).trialDays === 0
          ? { trialDays: 0 }
          : {}),
    };
    await this.outbox.enqueue({
      target: "payments",
      type: "subscription.create",
      idempotencyKey: `subscription:${tenantPublicId}:${randomUUID()}`,
      payload,
      requestHash: hashPayload(payload),
    });
  }

  /** `IDEMPOTENCY_CONFLICT` indica que pagos ya tenía esa clave con otro contenido. */
  private async invalid(message: InboundMessage): Promise<void> {
    const { requestId, code } = parseInvalidRequest(message.data);
    logger[code === "IDEMPOTENCY_CONFLICT" ? "warn" : "error"]("Pagos rechazó una solicitud", {
      messageId: message.messageId,
      requestId,
      code,
    });
    if (!requestId) return;
    await this.outbox.resolveAcrossTenants("payments", requestId, { status: "failed", code });
  }

  /**
   * Un estado de una suscripción distinta de la de la cuenta se descarta; si la cuenta no tenía
   * ninguna, queda la del resultado. Uno igual de viejo o más que el aplicado no cambia nada.
   */
  private async subscriptionStatus(message: InboundMessage): Promise<PendingNotice | null> {
    const result = parseSubscriptionStatus(message.data);
    const occurredAt = instant(message.occurredAt, "occurredAt");
    const account = await this.accountOf(message, result.customerId);
    if (!account) return null;
    return runWithTenant(account.tenantId, async () => {
      const { id, subscriptionId, pendingChangePlanCode } = await this.accounts.lockOrCreate();
      if (subscriptionId && subscriptionId !== result.subscriptionId) {
        logger.warn("Estado de otra suscripción, se descarta", {
          messageId: message.messageId,
          type: message.type,
        });
        return null;
      }
      const subscription = await this.subscriptions.lockCurrent();
      if (!subscription) throw new Error("El taller no tiene suscripción");
      if (subscription.statusVersion && occurredAt <= subscription.statusVersion) return null;
      const plan = await this.plans.findByKey(result.planKey);
      if (!plan) throw new Error("El plan del resultado no existe");
      if (!subscriptionId) {
        await this.accounts.update(id, { subscriptionId: result.subscriptionId });
      }
      await this.subscriptions.update(subscription.id, {
        status: result.status,
        planId: plan.id,
        billingInterval: result.billingInterval,
        currentPeriodEnd: result.periodEndsAt,
        cancelAtPeriodEnd: result.cancelAtPeriodEnd,
        statusVersion: occurredAt,
      });
      if (
        result.status === "canceled" ||
        pendingChangePlanCode === `${result.planKey}-${result.billingInterval}`
      ) {
        await this.accounts.update(id, { pendingChangePlanCode: null });
      }
      const notice = cancellationNotice(subscription.status, result);
      return notice && { tenantId: account.tenantId, notice };
    });
  }

  private async charge(
    type: ChargeResultType,
    message: InboundMessage,
  ): Promise<PendingNotice | null> {
    const result = parseCharge(type, message.occurredAt, message.data);
    const account = await this.accountOf(message, result.customerId);
    if (!account) return null;
    const newPaymentLink = await runWithTenant(account.tenantId, () =>
      this.chargeResults.apply(result, message),
    );
    if (!newPaymentLink || result.chargeType !== "subscription" || !result.checkoutUrl) return null;
    return { tenantId: account.tenantId, notice: paymentPendingNotice(result.checkoutUrl) };
  }

  private async accountOf(
    message: InboundMessage,
    customerId: string,
  ): Promise<BillingAccount | null> {
    const account = await this.accounts.findByCustomerIdAcrossTenants(customerId);
    if (!account) this.discard(message);
    return account;
  }

  private discard({ messageId, type }: InboundMessage): void {
    logger.warn("Resultado de un cliente desconocido, se descarta", { messageId, type });
  }
}
