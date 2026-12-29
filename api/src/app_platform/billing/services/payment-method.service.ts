import { singleton } from "tsyringe";
import { AUDIT_ACTIONS, AuditLogService } from "../../../core/audit/services/audit-log.service.js";
import { resolveClientUrl } from "../../../core/config/client-url.js";
import { hashPayload, idempotencyKeyReused } from "../../../core/database/run-idempotent.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { PaymentsClient } from "../clients/payments.client.js";
import type { PaymentMethodPreparation, PaymentMethodView } from "../clients/payments.types.js";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
import { BillingMethodRequestDao } from "../daos/billing-method-request.dao.js";
import type { BillingMethodRequest } from "../entities/billing-method-request.entity.js";
import { callPayments } from "../utils/payments-errors.js";
import { BillingGateService } from "./billing-gate.service.js";
import { FiscalProfileService } from "./fiscal-profile.service.js";

/** Un método de pago sin el id de cliente de pagos. */
export type TenantPaymentMethod = Omit<PaymentMethodView, "customerId">;

const toTenantView = ({ customerId: _customerId, ...method }: PaymentMethodView) => method;

const newest = (methods: PaymentMethodView[]): PaymentMethodView | undefined =>
  [...methods].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

/** El disponible con cobro automático, si no el disponible más nuevo, si no el que espera 3DS. */
function activeMethod(methods: PaymentMethodView[]): PaymentMethodView | undefined {
  const available = methods.filter(({ status }) => status === "available");
  return (
    newest(available.filter(({ autoCharge }) => autoCharge)) ??
    newest(available) ??
    newest(methods.filter(({ status }) => status === "pending_authentication"))
  );
}

/**
 * Métodos de pago del taller activo, que se registran y consultan en pagos por HTTP. El
 * cliente de pagos sale de la cuenta del taller.
 */
@singleton()
export class PaymentMethodService {
  constructor(
    private gate: BillingGateService,
    private profiles: FiscalProfileService,
    private accounts: BillingAccountDao,
    private requests: BillingMethodRequestDao,
    private payments: PaymentsClient,
    private auditLog: AuditLogService,
  ) {}

  async prepare(requestHost?: string): Promise<PaymentMethodPreparation> {
    const { customerId } = await this.requireCustomer();
    const returnUrl = `${resolveClientUrl(requestHost)}/platform/subscription`;
    return callPayments(() => this.payments.preparePaymentMethod(customerId, returnUrl));
  }

  /**
   * Repetir la clave no vuelve a registrar: devuelve el estado actual del método. Un registro
   * que falla libera la clave.
   *
   * @param data Campos de la pasarela ya tokenizados. No se registran en ningún log.
   * @throws {BusinessError} 409 `REQUEST_IN_PROGRESS` mientras el primer envío no termina, o
   * `IDEMPOTENCY_KEY_REUSED` si la clave llega con otros datos.
   */
  async register(data: Record<string, unknown>, key: string): Promise<TenantPaymentMethod> {
    const { customerId, publicId } = await this.requireCustomer();
    const hash = hashPayload(data);
    const { created, request } = await this.requests.claim(key, hash);
    if (!created) return this.registered(customerId, request, hash);
    let method: PaymentMethodView;
    try {
      method = await callPayments(() => this.payments.registerPaymentMethod(customerId, data));
    } catch (error) {
      await this.requests.delete(request.id);
      throw error;
    }
    await this.requests.update(request.id, { methodId: method.id });
    await this.auditLog.recordForCurrentActor({
      action: AUDIT_ACTIONS.BILLING_PAYMENT_METHOD_REGISTERED,
      entity: "subscription",
      entityId: publicId,
      details: { status: method.status },
    });
    return toTenantView(method);
  }

  async current(): Promise<TenantPaymentMethod | null> {
    this.gate.requireConfigured();
    const customerId = (await this.accounts.findOne({}))?.customerId;
    if (!customerId) return null;
    const method = activeMethod(
      await callPayments(() => this.payments.listPaymentMethods(customerId)),
    );
    return method ? toTenantView(method) : null;
  }

  /** @returns `null` si el método no es del cliente del taller. */
  async refresh(methodId: string): Promise<TenantPaymentMethod | null> {
    const { customerId } = await this.requireCustomer();
    const methods = await callPayments(() => this.payments.listPaymentMethods(customerId));
    if (!methods.some(({ id }) => id === methodId)) return null;
    return toTenantView(
      await callPayments(() => this.payments.refreshPaymentMethod(customerId, methodId)),
    );
  }

  private async registered(
    customerId: string,
    { requestHash, methodId }: BillingMethodRequest,
    hash: string,
  ): Promise<TenantPaymentMethod> {
    if (requestHash !== hash) throw idempotencyKeyReused();
    if (!methodId) {
      throw new BusinessError(
        "El registro de tu método de pago se está procesando.",
        409,
        "REQUEST_IN_PROGRESS",
      );
    }
    return toTenantView(
      await callPayments(() => this.payments.refreshPaymentMethod(customerId, methodId)),
    );
  }

  private async requireCustomer(): Promise<{ customerId: string; publicId: string }> {
    const subscription = await this.gate.requireChargeable();
    await this.profiles.require();
    const customerId = (await this.accounts.findOne({}))?.customerId;
    if (!customerId) {
      throw new BusinessError(
        "Tus datos de cobro todavía se están registrando. Intenta en unos segundos.",
        409,
        "CUSTOMER_PENDING",
      );
    }
    return { customerId, publicId: subscription.tenant!.publicId };
  }
}
