import type { DataSource } from "typeorm";
import { BillingGatewayRegistry } from "../../src/app_platform/billing/services/gateways/billing-gateway.registry.js";
import { StripeBillingGateway } from "../../src/app_platform/billing/services/gateways/stripe-billing.gateway.js";
import { WompiBillingGateway } from "../../src/app_platform/billing/services/gateways/wompi-billing.gateway.js";
import { WompiChargeService } from "../../src/app_platform/billing/services/wompi-charge.service.js";
import { StripePriceDao } from "../../src/app_platform/billing/daos/stripe-price.dao.js";
import { WompiPriceDao } from "../../src/app_platform/billing/daos/wompi-price.dao.js";
import { PlanDao } from "../../src/app_platform/billing/daos/plan.dao.js";
import { SubscriptionDao } from "../../src/app_platform/billing/daos/subscription.dao.js";
import { WompiPaymentSourceDao } from "../../src/app_platform/billing/daos/wompi-payment-source.dao.js";
import { WompiChargeDao } from "../../src/app_platform/billing/daos/wompi-charge.dao.js";
import { StripePrice } from "../../src/app_platform/billing/entities/stripe-price.entity.js";
import { WompiPrice } from "../../src/app_platform/billing/entities/wompi-price.entity.js";
import { Plan } from "../../src/app_platform/billing/entities/plan.entity.js";
import { Subscription } from "../../src/app_platform/billing/entities/subscription.entity.js";
import { WompiPaymentSource } from "../../src/app_platform/billing/entities/wompi-payment-source.entity.js";
import { WompiCharge } from "../../src/app_platform/billing/entities/wompi-charge.entity.js";

// Grafo real de billing contra Postgres, para pruebas de integración.
export function billingDaos(ds: DataSource) {
  return {
    planDao: new PlanDao(ds.getRepository(Plan)),
    subscriptionDao: new SubscriptionDao(ds.getRepository(Subscription)),
    stripePriceDao: new StripePriceDao(ds.getRepository(StripePrice)),
    wompiPriceDao: new WompiPriceDao(ds.getRepository(WompiPrice)),
    wompiPaymentSourceDao: new WompiPaymentSourceDao(ds.getRepository(WompiPaymentSource)),
    wompiChargeDao: new WompiChargeDao(ds.getRepository(WompiCharge)),
  };
}

export function billingGatewayRegistry(ds: DataSource): BillingGatewayRegistry {
  const daos = billingDaos(ds);
  const wompiChargeService = new WompiChargeService(
    daos.wompiChargeDao,
    daos.wompiPriceDao,
    daos.subscriptionDao,
  );
  return new BillingGatewayRegistry(
    new StripeBillingGateway(daos.stripePriceDao),
    new WompiBillingGateway(
      daos.wompiPriceDao,
      daos.planDao,
      daos.subscriptionDao,
      daos.wompiPaymentSourceDao,
      wompiChargeService,
    ),
  );
}
