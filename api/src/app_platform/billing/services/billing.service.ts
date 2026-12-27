import { BusinessError } from "../../../core/http/business-error.js";
import { singleton } from "tsyringe";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import {
  allowSystemScope,
  getRequestActor,
  runWithTenant,
} from "../../../core/tenancy/tenant-context.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { PlanDao } from "../daos/plan.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { Plan, PlanKey } from "../entities/plan.entity.js";
import type { Subscription, SubscriptionStatus } from "../entities/subscription.entity.js";
import type { AssignSubscriptionDto } from "../dtos/assign-subscription.dto.js";
import type { BillingCurrency, BillingProvider } from "../../../core/tenancy/tenant-region.js";
import { WHATSAPP_PACKAGE_SIZES, type WhatsappPackageSize } from "../constants.js";
import type { BillingGateway, CreateBillingCustomerInput } from "./gateways/billing-gateway.js";
import { BillingGatewayRegistry } from "./gateways/billing-gateway.registry.js";
import {
  effectiveLimits,
  MissingSubscriptionError,
  PlanLimitService,
  type PlanLimits,
  type PlanUsage,
} from "./plan-limit.service.js";

export interface PlanSummary {
  // null = onboarding: todavía sin elegir plan.
  plan: Pick<Plan, "key" | "name" | "maxUsers" | "maxBranches"> | null;
  status: SubscriptionStatus;
  billingProvider: BillingProvider;
  currency: BillingCurrency;
  currentPeriodEnd: Date | null;
  billingInterval: "month" | "year" | null;
  // Plan elegido que se aplica en la próxima renovación (solo Wompi).
  pendingPlan: { key: PlanKey; name: string; billingInterval: "month" | "year" } | null;
  cancelAtPeriodEnd: boolean;
  extraUsers: number;
  extraBranches: number;
  limits: PlanLimits | null;
  usage: PlanUsage;
}

export interface TenantPlanSummary extends PlanSummary {
  tenantId: string;
  tenantName: string;
}

export interface PublicPlanOption {
  key: Exclude<PlanKey, "platform">;
  name: string;
  maxUsers: number | null;
  maxBranches: number | null;
  whatsappMonthlyQuota: number | null;
  monthlyPrice: string | null;
  yearlyPrice: string | null;
  currency: BillingCurrency;
}

export interface WhatsappPackageOption {
  size: WhatsappPackageSize;
  // null = precio sin configurar todavía en la pasarela del taller; el cliente
  // lo muestra como no disponible y el checkout rechaza igual en servidor.
  price: string | null;
  currency: BillingCurrency;
}

export class PlanDowngradeError extends BusinessError {}

const toPlan = ({ key, name, maxUsers, maxBranches }: Plan) => ({
  key,
  name,
  maxUsers,
  maxBranches,
});

@singleton()
export class BillingService {
  constructor(
    private planDao: PlanDao,
    private subscriptionDao: SubscriptionDao,
    private planLimitService: PlanLimitService,
    private gatewayRegistry: BillingGatewayRegistry,
    // Opcional como en Sale/Quote: best-effort, no rompe la facturación.
    private auditLog?: AuditLogService,
  ) {}

  async startSubscription(
    planKey: PlanKey,
    status: SubscriptionStatus,
    options: { stripeCustomerId?: string; billingInterval?: "month" | "year" } = {},
  ): Promise<Subscription> {
    const plan = await this.requirePlan(planKey);
    return this.subscriptionDao.create({
      planId: plan.id,
      status,
      stripeCustomerId: options.stripeCustomerId ?? null,
      billingInterval: options.billingInterval ?? null,
    });
  }

  // Registro público: crea el cliente del taller en la pasarela de su país.
  // Único punto por el que AuthService toca una pasarela al registrar (así los
  // tests de auth mockean BillingService y nunca cargan un cliente real).
  async createCustomerForTenant(
    provider: BillingProvider,
    input: CreateBillingCustomerInput,
  ): Promise<string | null> {
    return this.gatewayRegistry.forProvider(provider).createCustomer(input);
  }

  // Registro público: el owner todavía no elige plan (eso pasa después, en el
  // onboarding -- ver selectPlan). stripeCustomerId null = pasarela sin
  // cliente previo (Wompi).
  async startSubscriptionWithoutPlan(stripeCustomerId: string | null): Promise<Subscription> {
    return this.subscriptionDao.create({
      planId: null,
      status: "incomplete",
      stripeCustomerId,
    });
  }

  // Paso de onboarding post-registro: el owner elige plan+ciclo desde las
  // cards, esto recién ahí crea el checkout en la pasarela del taller.
  async selectPlan(
    planKey: Exclude<PlanKey, "platform">,
    billingInterval: "month" | "year",
    requestHost?: string,
  ): Promise<string> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();

    const plan = await this.requirePlan(planKey);
    const checkout = await this.gatewayOf(subscription).createPlanCheckout(
      subscription,
      planKey,
      billingInterval,
      requestHost,
    );

    if (checkout.applyPlan) {
      await this.subscriptionDao.update(subscription.id, { planId: plan.id, billingInterval });
    }
    await this.auditLog?.recordForCurrentActor({
      action: AUDIT_ACTIONS.BILLING_PLAN_SELECTED,
      entity: "subscription",
      entityId: subscription.tenant!.publicId,
      details: { planKey, billingInterval },
    });

    return checkout.url;
  }

  async getCurrent(): Promise<PlanSummary> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    return this.summarize(subscription);
  }

  async listPlans(): Promise<Plan[]> {
    return this.planDao.findAll();
  }

  // Para las cards de onboarding post-registro: planes públicos con su precio
  // real en la pasarela del taller (ya incluye IVA), sin exponer el catálogo
  // interno completo.
  async listPublicPlans(): Promise<PublicPlanOption[]> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    const gateway = this.gatewayOf(subscription);
    const plans = await this.planDao.findAll();
    return Promise.all(
      plans
        .filter((plan) => plan.isPublic)
        .map(async (plan) => {
          const planKey = plan.key as Exclude<PlanKey, "platform">;
          const [monthlyPrice, yearlyPrice] = await Promise.all([
            gateway.planPrice(planKey, "month"),
            gateway.planPrice(planKey, "year"),
          ]);
          return {
            key: planKey,
            name: plan.name,
            maxUsers: plan.maxUsers,
            maxBranches: plan.maxBranches,
            whatsappMonthlyQuota: plan.whatsappMonthlyQuota,
            monthlyPrice,
            yearlyPrice,
            currency: subscription.tenant!.currency,
          };
        }),
    );
  }

  // Portal de la pasarela: cancelar, cambiar de plan o de método de pago.
  async createCustomerPortalSession(requestHost?: string): Promise<string> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    return this.gatewayOf(subscription).createCustomerPortalSession(subscription, requestHost);
  }

  // Precios reales de la pasarela (ya incluyen IVA) para las cards de paquetes
  // -- el cliente nunca hardcodea cifras, solo muestra lo que devuelve esto.
  async listWhatsappPackages(): Promise<WhatsappPackageOption[]> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    const gateway = this.gatewayOf(subscription);
    return Promise.all(
      WHATSAPP_PACKAGE_SIZES.map(async (size) => ({
        size,
        price: await gateway.whatsappPackagePrice(size),
        currency: subscription.tenant!.currency,
      })),
    );
  }

  // Compra de paquete extra de mensajes de WhatsApp -- one-time, no acumulable.
  async createWhatsappPackageCheckout(
    size: WhatsappPackageSize,
    requestHost?: string,
  ): Promise<string> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    return this.gatewayOf(subscription).createWhatsappPackageCheckout(
      subscription,
      size,
      requestHost,
    );
  }

  async listTenants(): Promise<TenantPlanSummary[]> {
    const subscriptions = await allowSystemScope(() => this.subscriptionDao.findAllAcrossTenants());
    return Promise.all(
      subscriptions.map((subscription) =>
        runWithTenant(subscription.tenantId, async () => ({
          tenantId: subscription.tenant!.publicId,
          tenantName: subscription.tenant!.name,
          ...(await this.summarize(subscription)),
        })),
      ),
    );
  }

  // Bajar de plan o quitar extras solo procede si el uso actual ya cabe: nunca se
  // desactiva a nadie automáticamente.
  async assign(tenantPublicId: string, data: AssignSubscriptionDto): Promise<PlanSummary | null> {
    const found = await allowSystemScope(() =>
      this.subscriptionDao.findByTenantPublicIdAcrossTenants(tenantPublicId),
    );
    if (!found) return null;
    const plan = await this.requirePlan(data.planKey);
    // El actor se captura antes de entrar al tenant afectado (ese scope no
    // lleva actor): la bitácora debe decir qué admin cambió el plan.
    const actor = getRequestActor();

    const summary = await runWithTenant(found.tenantId, () =>
      runInTransaction(async () => {
        const current = await this.subscriptionDao.lockCurrent();
        if (!current) throw new MissingSubscriptionError();
        const next = {
          ...current,
          plan,
          extraUsers: data.extraUsers ?? current.extraUsers,
          extraBranches: data.extraBranches ?? current.extraBranches,
        } as Subscription;
        const limits = effectiveLimits(next);
        const usage = await this.planLimitService.usage();
        if (limits.users !== null && usage.users > limits.users) {
          throw new PlanDowngradeError(
            `El taller tiene ${usage.users} usuarios activos y el plan permite ${limits.users}`,
          );
        }
        if (limits.branches !== null && usage.branches > limits.branches) {
          throw new PlanDowngradeError(
            `El taller tiene ${usage.branches} sucursales activas y el plan permite ${limits.branches}`,
          );
        }
        const updated = await this.subscriptionDao.update(current.id, {
          planId: plan.id,
          extraUsers: next.extraUsers,
          extraBranches: next.extraBranches,
          status: data.status ?? current.status,
          pendingPlanId: null,
          pendingBillingInterval: null,
        });

        // next, no current: lleva las cantidades nuevas, no las que tenía antes de este assign.
        const gatewayChanges = await this.gatewayRegistry
          .forProvider(found.tenant!.billingProvider)
          .syncExtras(next);
        const stripeExtrasSubscriptionId =
          gatewayChanges.stripeExtrasSubscriptionId === undefined
            ? current.stripeExtrasSubscriptionId
            : gatewayChanges.stripeExtrasSubscriptionId;
        if (stripeExtrasSubscriptionId !== current.stripeExtrasSubscriptionId) {
          await this.subscriptionDao.update(current.id, { stripeExtrasSubscriptionId });
        }

        return this.summarize({
          ...updated!,
          plan,
          tenant: found.tenant,
          stripeExtrasSubscriptionId,
        });
      }),
    );
    await this.auditLog?.record({
      tenantId: found.tenantId,
      userId: actor?.userId ?? null,
      action: AUDIT_ACTIONS.BILLING_PLAN_ASSIGNED,
      entity: "subscription",
      entityId: tenantPublicId,
      details: {
        planKey: data.planKey,
        status: data.status ?? null,
        extraUsers: data.extraUsers ?? null,
        extraBranches: data.extraBranches ?? null,
      },
    });
    return summary;
  }

  private gatewayOf(subscription: Subscription): BillingGateway {
    return this.gatewayRegistry.forProvider(subscription.tenant!.billingProvider);
  }

  private async requirePlan(key: PlanKey): Promise<Plan> {
    const plan = await this.planDao.findByKey(key);
    if (!plan) throw new Error(`Plan ${key} no existe`);
    return plan;
  }

  private async summarize(subscription: Subscription): Promise<PlanSummary> {
    return {
      plan: subscription.plan ? toPlan(subscription.plan) : null,
      status: subscription.status,
      billingProvider: subscription.tenant!.billingProvider,
      currency: subscription.tenant!.currency,
      currentPeriodEnd: subscription.currentPeriodEnd,
      billingInterval: subscription.billingInterval,
      pendingPlan:
        subscription.pendingPlan && subscription.pendingBillingInterval
          ? {
              key: subscription.pendingPlan.key,
              name: subscription.pendingPlan.name,
              billingInterval: subscription.pendingBillingInterval,
            }
          : null,
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd ?? false,
      extraUsers: subscription.extraUsers,
      extraBranches: subscription.extraBranches,
      limits: subscription.plan ? effectiveLimits(subscription) : null,
      usage: await this.planLimitService.usage(),
    };
  }
}
