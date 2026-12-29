import { singleton } from "tsyringe";
import { AUDIT_ACTIONS, AuditLogService } from "../../../core/audit/services/audit-log.service.js";
import { resolveClientUrl } from "../../../core/config/client-url.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { PaymentsClient } from "../clients/payments.client.js";
import type { PaymentMethodPreparation, PaymentMethodView } from "../clients/payments.types.js";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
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
    private payments: PaymentsClient,
    private auditLog: AuditLogService,
  ) {}

  async prepare(requestHost?: string): Promise<PaymentMethodPreparation> {
    const { customerId } = await this.requireCustomer();
    const returnUrl = `${resolveClientUrl(requestHost)}/platform/subscription`;
    return callPayments(() => this.payments.preparePaymentMethod(customerId, returnUrl));
  }

  /** @param data Campos de la pasarela ya tokenizados. No se registran en ningún log. */
  async register(data: Record<string, unknown>): Promise<TenantPaymentMethod> {
    const { customerId, publicId } = await this.requireCustomer();
    const method = await callPayments(() => this.payments.registerPaymentMethod(customerId, data));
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
