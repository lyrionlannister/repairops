import { singleton } from "tsyringe";
import { allowSystemScope, runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { PlanDao } from "../daos/plan.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { Plan, PlanKey } from "../entities/plan.entity.js";
import type { Subscription, SubscriptionStatus } from "../entities/subscription.entity.js";
import type { BillingCurrency, TenantCountry } from "../../../core/tenancy/tenant-region.js";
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
  currency: BillingCurrency;
  country: TenantCountry;
  currentPeriodEnd: Date | null;
  billingInterval: "month" | "year" | null;
  /** Plan elegido que se aplica en la próxima renovación. */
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
  ) {}

  async startSubscription(
    planKey: PlanKey,
    status: SubscriptionStatus,
    options: { billingInterval?: "month" | "year" } = {},
  ): Promise<Subscription> {
    const plan = await this.requirePlan(planKey);
    return this.subscriptionDao.create({
      planId: plan.id,
      status,
      billingInterval: options.billingInterval ?? null,
    });
  }

  /**
   * La suscripción de un taller recién registrado: sin plan e `incomplete` hasta que elija
   * uno. Los resultados de pagos dan por hecho que todo taller tiene la suya.
   */
  async startSubscriptionWithoutPlan(): Promise<Subscription> {
    return this.subscriptionDao.create({ planId: null, status: "incomplete" });
  }

  async getCurrent(): Promise<PlanSummary> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    return this.summarize(subscription);
  }

  async listPlans(): Promise<Plan[]> {
    return this.planDao.findAll();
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

  private async requirePlan(key: PlanKey): Promise<Plan> {
    const plan = await this.planDao.findByKey(key);
    if (!plan) throw new Error(`Plan ${key} no existe`);
    return plan;
  }

  private async summarize(subscription: Subscription): Promise<PlanSummary> {
    return {
      plan: subscription.plan ? toPlan(subscription.plan) : null,
      status: subscription.status,
      currency: subscription.tenant!.currency,
      country: subscription.tenant!.country,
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
