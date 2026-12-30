import { Decimal } from "decimal.js";
import { singleton } from "tsyringe";
import { toMoney } from "../../../core/common/utils/money.js";
import type { BillingCurrency } from "../../../core/tenancy/tenant-region.js";
import { WHATSAPP_PACKAGE_SIZES, type WhatsappPackageSize } from "../constants.js";
import { CatalogDao } from "../daos/catalog.dao.js";
import { PlanDao } from "../daos/plan.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { PlanKey } from "../entities/plan.entity.js";
import type { ExtraKind } from "./billing-commands.service.js";
import { MissingSubscriptionError } from "./plan-limit.service.js";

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

/** `price` incluye impuesto; `null` significa que no está a la venta en el país del taller. */
export interface WhatsappPackageOption {
  size: WhatsappPackageSize;
  price: string | null;
  currency: BillingCurrency;
}

export interface ExtraOption {
  kind: ExtraKind;
  price: string | null;
  currency: BillingCurrency;
}

/** Lo que el taller activo puede comprar, con el precio vigente de la copia del catálogo. */
@singleton()
export class BillingCatalogService {
  constructor(
    private catalog: CatalogDao,
    private plans: PlanDao,
    private subscriptions: SubscriptionDao,
  ) {}

  /** Planes públicos con algún ciclo activo en el catálogo. */
  async listPublicPlans(): Promise<PublicPlanOption[]> {
    const { country, currency } = await this.region();
    const onSale = new Set((await this.catalog.listPlans()).map(({ itemCode }) => itemCode));
    const options = (await this.plans.findAll())
      .filter((plan) => plan.isPublic)
      .filter(({ key }) => onSale.has(`${key}-month`) || onSale.has(`${key}-year`))
      .map(async (plan) => ({
        key: plan.key as Exclude<PlanKey, "platform">,
        name: plan.name,
        maxUsers: plan.maxUsers,
        maxBranches: plan.maxBranches,
        whatsappMonthlyQuota: plan.whatsappMonthlyQuota,
        monthlyPrice: await this.price(`${plan.key}-month`, country),
        yearlyPrice: await this.price(`${plan.key}-year`, country),
        currency,
      }));
    return Promise.all(options);
  }

  async listWhatsappPackages(): Promise<WhatsappPackageOption[]> {
    const { country, currency } = await this.region();
    return Promise.all(
      WHATSAPP_PACKAGE_SIZES.map(async (size) => ({
        size,
        price: await this.price(`whatsapp-${size}`, country),
        currency,
      })),
    );
  }

  async listExtras(): Promise<ExtraOption[]> {
    const { country, currency } = await this.region();
    return Promise.all(
      (["user", "branch"] as const).map(async (kind) => ({
        kind,
        price: await this.price(`extra-${kind}`, country),
        currency,
      })),
    );
  }

  private async region(): Promise<{ country: string; currency: BillingCurrency }> {
    const subscription = await this.subscriptions.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    const { country, currency } = subscription.tenant!;
    return { country, currency };
  }

  /** El catálogo publica el precio sin impuesto; aquí se suma, como lo cobra pagos. */
  private async price(itemCode: string, country: string): Promise<string | null> {
    if (!(await this.catalog.findItem(itemCode))?.active) return null;
    const price = await this.catalog.currentPrice(itemCode, country, new Date());
    if (!price?.amount) return null;
    const factor = new Decimal(price.taxRate).dividedBy(100).plus(1);
    return toMoney(new Decimal(price.amount).times(factor));
  }
}
