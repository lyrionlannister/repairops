import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import { WompiChargeDao } from "../daos/wompi-charge.dao.js";
import { WompiPaymentSourceDao } from "../daos/wompi-payment-source.dao.js";
import type { Subscription } from "../entities/subscription.entity.js";
import type { WompiCharge } from "../entities/wompi-charge.entity.js";
import type {
  WompiPaymentSource,
  WompiPaymentSourceFailure,
  WompiPaymentSourceStatus,
} from "../entities/wompi-payment-source.entity.js";
import type { RegisterWompiPaymentSourceDto } from "../dtos/register-wompi-payment-source.dto.js";
import {
  apiUrl,
  getAcceptanceTokens,
  getTokenizationKey,
  wompiPublicKey,
  type WompiAcceptanceTokens,
} from "../clients/wompi.client.js";
import { MissingSubscriptionError } from "./plan-limit.service.js";
import { WompiChargeService } from "./wompi-charge.service.js";
import {
  WompiPaymentSourceService,
  type WompiPaymentSourceProgress,
} from "./wompi-payment-source.service.js";
import { WompiRenewalService } from "./wompi-renewal.service.js";

export interface WompiPaymentSourceSummary {
  type: WompiPaymentSource["type"];
  brand: string | null;
  lastFour: string | null;
  expMonth: number | null;
  expYear: number | null;
  autoCharge: boolean;
}

export interface WompiPaymentSourceAttempt {
  id: string;
  status: WompiPaymentSourceStatus;
  failureReason: WompiPaymentSourceFailure | null;
  paymentSource: WompiPaymentSourceSummary;
  challenge: { step: string | null; stepStatus: string | null; html: string | null } | null;
}

export interface WompiPendingPayment {
  amount: string;
  currency: string;
  periodStart: Date;
  periodEnd: Date;
  checkoutUrl: string;
}

const toSummary = (source: WompiPaymentSource): WompiPaymentSourceSummary => ({
  type: source.type,
  brand: source.brand,
  lastFour: source.lastFour,
  expMonth: source.expMonth,
  expYear: source.expYear,
  autoCharge: source.autoCharge,
});

const toAttempt = ({ source, challenge }: WompiPaymentSourceProgress): WompiPaymentSourceAttempt => ({
  id: source.publicId,
  status: source.status,
  failureReason: source.failureReason,
  paymentSource: toSummary(source),
  challenge: challenge && {
    step: challenge.current_step ?? null,
    stepStatus: challenge.current_step_status ?? null,
    html: challenge.three_ds_method_data ?? null,
  },
});

const paymentInProgress = () =>
  new BusinessError("Hay un pago en proceso. Espera la confirmación de Wompi.", 409);

@singleton()
export class WompiPaymentService {
  constructor(
    private subscriptionDao: SubscriptionDao,
    private wompiPaymentSourceDao: WompiPaymentSourceDao,
    private wompiChargeDao: WompiChargeDao,
    private wompiChargeService: WompiChargeService,
    private wompiPaymentSourceService: WompiPaymentSourceService,
    private wompiRenewalService: WompiRenewalService,
    private auditLog?: AuditLogService,
  ) {}

  // apiUrl: el navegador tokeniza la tarjeta directo contra Wompi (sandbox o
  // producción según la configuración); el número nunca pasa por este API.
  async acceptance(): Promise<
    WompiAcceptanceTokens & { publicKey: string; apiUrl: string; tokenizationKey: string }
  > {
    await this.requireWompiSubscription();
    const [tokens, tokenizationKey] = await Promise.all([
      getAcceptanceTokens(),
      getTokenizationKey(),
    ]);
    return { publicKey: wompiPublicKey(), apiUrl: apiUrl(), tokenizationKey, ...tokens };
  }

  async activeSource(): Promise<WompiPaymentSourceSummary | null> {
    await this.requireWompiSubscription();
    const source = await this.wompiPaymentSourceDao.findActive();
    return source ? toSummary(source) : null;
  }

  async registerSource(
    data: RegisterWompiPaymentSourceDto,
    customerEmail: string,
  ): Promise<WompiPaymentSourceAttempt> {
    await this.requireWompiSubscription();
    const progress = await this.wompiPaymentSourceService.register(data, customerEmail);
    await this.payDueIfActivated(progress);
    return toAttempt(progress);
  }

  // null = la tarjeta no existe en este taller.
  async sourceAttempt(id: string): Promise<WompiPaymentSourceAttempt | null> {
    await this.requireWompiSubscription();
    const source = await this.wompiPaymentSourceDao.findById(id);
    if (!source) return null;
    try {
      const progress = await this.wompiPaymentSourceService.refresh(source);
      await this.payDueIfActivated(progress);
      return toAttempt(progress);
    } catch (error) {
      // El navegador consulta cada pocos segundos: una falla pasajera de Wompi
      // no termina la verificación.
      logger.error(`No se pudo consultar la tarjeta ${source.publicId} en Wompi`, error);
      return toAttempt({ source, challenge: null, activated: false });
    }
  }

  async pendingPayment(): Promise<WompiPendingPayment | null> {
    const subscription = await this.requireWompiSubscription();
    const charge = await this.wompiChargeDao.findOpen(subscription.id);
    const payable =
      charge?.channel === "checkout" && (!charge.expiresAt || charge.expiresAt > new Date());
    return payable ? this.toPendingPayment(charge) : null;
  }

  async reopenPayment(): Promise<WompiPendingPayment | null> {
    const pending = await this.pendingPayment();
    if (pending) return pending;
    const subscription = await this.requireWompiSubscription();
    if (subscription.status !== "past_due" || !subscription.plan) {
      throw new BusinessError("No tienes pagos vencidos", 409);
    }
    const open = await this.wompiChargeDao.findOpen(subscription.id);
    if (open) await this.closeOrReject(open);
    const charge = await this.wompiRenewalService.openManualPayment(subscription);
    return charge ? this.toPendingPayment(charge) : null;
  }

  async cancelRenewal(): Promise<void> {
    const subscription = await this.requireWompiSubscription();
    if (subscription.status === "past_due") {
      await this.cancelOverdue(subscription);
    } else if (subscription.status === "trialing" || subscription.status === "active") {
      await this.subscriptionDao.update(subscription.id, { cancelAtPeriodEnd: true });
    } else {
      throw new BusinessError("Tu suscripción no tiene una renovación activa", 409);
    }
    await this.audit(subscription, AUDIT_ACTIONS.BILLING_RENEWAL_CANCELED);
  }

  async resumeRenewal(): Promise<void> {
    const subscription = await this.requireWompiSubscription();
    if (!subscription.cancelAtPeriodEnd) {
      throw new BusinessError("Tu renovación no está cancelada", 409);
    }
    await this.subscriptionDao.update(subscription.id, { cancelAtPeriodEnd: false });
    await this.audit(subscription, AUDIT_ACTIONS.BILLING_RENEWAL_RESUMED);
  }

  // Con el periodo vencido no queda servicio pagado que respetar: termina ya,
  // cerrando antes el enlace para que no se pueda pagar algo cancelado.
  private async cancelOverdue(subscription: Subscription): Promise<void> {
    const open = await this.wompiChargeDao.findOpen(subscription.id);
    if (open) await this.closeOrReject(open);
    await runInTransaction(async () => {
      const current = await this.subscriptionDao.lockCurrent();
      if (current?.status !== "past_due" || (await this.wompiChargeDao.findOpen(subscription.id))) {
        throw paymentInProgress();
      }
      await this.subscriptionDao.update(subscription.id, {
        status: "canceled",
        pendingPlanId: null,
        pendingBillingInterval: null,
      });
    });
  }

  private async closeOrReject(open: WompiCharge): Promise<void> {
    if (open.channel === "auto") throw paymentInProgress();
    const result = await this.wompiChargeService.closeCheckout(open);
    if (result === "in_progress") throw paymentInProgress();
    if (result === "settled") {
      throw new BusinessError("Wompi acaba de confirmar tu pago. Actualiza la página.", 409);
    }
  }

  // La tarjeta ya quedó registrada: si el cobro falla aquí, lo resuelve la
  // conciliación y el registro no se reporta como fallido.
  private async payDueIfActivated({ source, activated }: WompiPaymentSourceProgress): Promise<void> {
    if (!activated) return;
    try {
      await this.wompiRenewalService.payDueWithSource(source);
    } catch (error) {
      logger.error(`No se pudo cobrar lo vencido con la tarjeta ${source.publicId}`, error);
    }
  }

  private async toPendingPayment(charge: WompiCharge): Promise<WompiPendingPayment> {
    const source = await this.wompiPaymentSourceDao.findActive();
    return {
      amount: charge.amount,
      currency: charge.currency,
      periodStart: charge.periodStart,
      periodEnd: charge.periodEnd,
      checkoutUrl: this.wompiChargeService.checkoutUrl(charge, source?.customerEmail ?? null),
    };
  }

  private async audit(
    subscription: Subscription,
    action:
      | typeof AUDIT_ACTIONS.BILLING_RENEWAL_CANCELED
      | typeof AUDIT_ACTIONS.BILLING_RENEWAL_RESUMED,
  ): Promise<void> {
    await this.auditLog?.recordForCurrentActor({
      action,
      entity: "subscription",
      entityId: subscription.tenant!.publicId,
      details: {},
    });
  }

  private async requireWompiSubscription(): Promise<Subscription> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    if (subscription.tenant!.billingProvider !== "wompi") {
      throw new BusinessError("Este taller no paga con Wompi", 400);
    }
    return subscription;
  }
}
