import type { DataSource } from "typeorm";
import { BillingGatewayRegistry } from "../../src/app_platform/billing/services/gateways/billing-gateway.registry.js";
import { StripeBillingGateway } from "../../src/app_platform/billing/services/gateways/stripe-billing.gateway.js";
import { WompiBillingGateway } from "../../src/app_platform/billing/services/gateways/wompi-billing.gateway.js";
import { WompiChargeService } from "../../src/app_platform/billing/services/wompi-charge.service.js";
import type { BillingNoticeService } from "../../src/app_platform/billing/services/billing-notice.service.js";
import { WompiPaymentService } from "../../src/app_platform/billing/services/wompi-payment.service.js";
import { WompiPaymentSourceService } from "../../src/app_platform/billing/services/wompi-payment-source.service.js";
import { WompiRenewalService } from "../../src/app_platform/billing/services/wompi-renewal.service.js";
import { WompiWebhookService } from "../../src/app_platform/billing/services/wompi-webhook.service.js";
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

const silentNotices = { notifyOwners: () => Promise.resolve() } as unknown as BillingNoticeService;

export function wompiServices(ds: DataSource, notices: BillingNoticeService = silentNotices) {
  const daos = billingDaos(ds);
  const charges = new WompiChargeService(
    daos.wompiChargeDao,
    daos.wompiPriceDao,
    daos.subscriptionDao,
    notices,
  );
  const sources = new WompiPaymentSourceService(daos.wompiPaymentSourceDao);
  const renewal = new WompiRenewalService(
    daos.subscriptionDao,
    daos.wompiChargeDao,
    daos.wompiPaymentSourceDao,
    charges,
    notices,
    sources,
  );
  const payments = new WompiPaymentService(
    daos.subscriptionDao,
    daos.wompiPaymentSourceDao,
    daos.wompiChargeDao,
    charges,
    sources,
    renewal,
  );
  const webhook = new WompiWebhookService(daos.wompiChargeDao, charges);
  return { daos, charges, sources, renewal, payments, webhook };
}

export function billingGatewayRegistry(ds: DataSource): BillingGatewayRegistry {
  const { daos, charges } = wompiServices(ds);
  return new BillingGatewayRegistry(
    new StripeBillingGateway(daos.stripePriceDao),
    new WompiBillingGateway(
      daos.wompiPriceDao,
      daos.planDao,
      daos.subscriptionDao,
      daos.wompiPaymentSourceDao,
      daos.wompiChargeDao,
      charges,
    ),
  );
}
