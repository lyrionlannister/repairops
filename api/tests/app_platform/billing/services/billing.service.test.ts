import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BillingService } from "../../../../src/app_platform/billing/services/billing.service.js";
import {
  createBillingPortalSession,
  createOneTimeCheckoutSession,
  createSubscriptionCheckoutSession,
} from "../../../../src/app_platform/billing/clients/stripe.client.js";
import { TRIAL_PERIOD_DAYS } from "../../../../src/app_platform/billing/constants.js";
import { MissingSubscriptionError } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import type { PlanDao } from "../../../../src/app_platform/billing/daos/plan.dao.js";
import type { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import type { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import type { StripePriceDao } from "../../../../src/app_platform/billing/daos/stripe-price.dao.js";
import type { Subscription } from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import { BillingGatewayRegistry } from "../../../../src/app_platform/billing/services/gateways/billing-gateway.registry.js";
import { StripeBillingGateway } from "../../../../src/app_platform/billing/services/gateways/stripe-billing.gateway.js";
import { WompiBillingGateway } from "../../../../src/app_platform/billing/services/gateways/wompi-billing.gateway.js";
import type { WompiPriceDao } from "../../../../src/app_platform/billing/daos/wompi-price.dao.js";
import type { WompiPaymentSourceDao } from "../../../../src/app_platform/billing/daos/wompi-payment-source.dao.js";
import type { WompiChargeService } from "../../../../src/app_platform/billing/services/wompi-charge.service.js";

// Mock compartido de Stripe (tests/support/stripe-client.mock.ts): con
// pool vmThreads el servicio queda ligado a la instancia del primer
// archivo que lo importa; si cada archivo usa su propia factoría, los
// demás afirman sobre otra instancia (0 llamadas) o sobre el cliente
// real ("Falta STRIPE_PRIVATE_KEY") solo en la suite completa.
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock("../../../../src/app_platform/billing/clients/wompi.client.js", async (importOriginal) =>
  (await import("../../../support/wompi-client.mock.js")).wompiClientModuleMock(importOriginal),
);
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

// selectPlan/portal/paquetes no usan transacciones: no cargar AppDataSource
// (data-source arrastra entidades de otros frentes en curso).
vi.mock("../../../../src/core/database/transaction-context.js", () => ({
  runInTransaction: async (fn: () => Promise<unknown>) => fn(),
}));

const makeSubscription = (overrides: Partial<Subscription> = {}): Subscription =>
  ({
    id: "sub-1",
    stripeCustomerId: "cus_test",
    stripeSubscriptionId: null,
    trialStartedAt: null,
    extraUsers: 0,
    extraBranches: 0,
    tenant: { publicId: "tenant-public-1", billingProvider: "stripe", currency: "MXN" },
    ...overrides,
  }) as Subscription;

// Los mocks de stripe.client se comparten entre tests del archivo: limpiar el
// historial antes de cada uno para que los "not.toHaveBeenCalled" sean fiables.
beforeEach(() => {
  vi.clearAllMocks();
});

function makeService(
  subscription: Subscription | null,
  stripePriceByKey: (key: string) => unknown = () => ({ stripePriceId: "price_test123" }),
  wompiPriceByKey: (key: string) => unknown = () => null,
) {
  const wompiPriceDao = {
    findByKey: vi.fn().mockImplementation((key: string) => Promise.resolve(wompiPriceByKey(key))),
  } as unknown as WompiPriceDao;
  const planDao = {
    findByKey: vi.fn().mockResolvedValue({ id: "plan-1", key: "basico" }),
    findAll: vi.fn().mockResolvedValue([
      { key: "basico", name: "Básico", maxUsers: 5, maxBranches: 1, whatsappMonthlyQuota: 300, isPublic: true },
      { key: "platform", name: "Plataforma", maxUsers: null, maxBranches: null, whatsappMonthlyQuota: null, isPublic: false },
    ]),
  } as unknown as PlanDao;
  const stripePriceDao = {
    findByKey: vi.fn().mockImplementation((key: string) => Promise.resolve(stripePriceByKey(key))),
  } as unknown as StripePriceDao;
  const subscriptionDao = {
    findCurrent: vi.fn().mockResolvedValue(subscription),
    update: vi.fn().mockResolvedValue(subscription),
  } as unknown as SubscriptionDao;
  const planLimitService = {} as unknown as PlanLimitService;

  const registry = new BillingGatewayRegistry(
    new StripeBillingGateway(stripePriceDao),
    new WompiBillingGateway(
      wompiPriceDao,
      planDao,
      subscriptionDao,
      { findActive: vi.fn().mockResolvedValue(null) } as unknown as WompiPaymentSourceDao,
      {} as WompiChargeService,
    ),
  );

  return {
    service: new BillingService(planDao, subscriptionDao, planLimitService, registry),
    subscriptionDao,
  };
}

const wompiSubscription = () =>
  makeSubscription({
    stripeCustomerId: null,
    tenant: { publicId: "tenant-co", billingProvider: "wompi", currency: "COP" } as Subscription["tenant"],
  });

describe("BillingService.selectPlan: un trial por taller", () => {
  it("incluye trial_period_days la primera vez (nunca tuvo una Subscription de Stripe)", async () => {
    const { service } = makeService(makeSubscription({ stripeSubscriptionId: null }));

    await service.selectPlan("basico", "month");

    expect(createSubscriptionCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ trialPeriodDays: TRIAL_PERIOD_DAYS }),
    );
  });

  it("no da un segundo trial si ya tuvo una Subscription antes, aunque hoy esté cancelada", async () => {
    const { service } = makeService(makeSubscription({ stripeSubscriptionId: "sub_old_canceled" }));

    await service.selectPlan("crecimiento", "year");

    expect(createSubscriptionCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ trialPeriodDays: undefined }),
    );
  });
});

describe("BillingService.selectPlan con una suscripción de Stripe vigente", () => {
  it.each(["trialing", "active"] as const)("%s: no abre otro Checkout ni cambia el plan", async (status) => {
    const { service, subscriptionDao } = makeService(
      makeSubscription({ stripeSubscriptionId: "sub_live", status }),
    );

    await expect(service.selectPlan("cadena", "month")).rejects.toMatchObject({ status: 409 });

    expect(createSubscriptionCheckoutSession).not.toHaveBeenCalled();
    expect(subscriptionDao.update).not.toHaveBeenCalled();
  });
});

describe("BillingService.createCustomerPortalSession", () => {
  it("crea la sesión del portal con el customer del taller y vuelve al inicio", async () => {
    const { service } = makeService(makeSubscription());

    const url = await service.createCustomerPortalSession();

    expect(url).toBe("https://billing.stripe.com/portal/test");
    expect(createBillingPortalSession).toHaveBeenCalledWith({
      stripeCustomerId: "cus_test",
      returnUrl: "http://localhost:5173/home",
    });
  });

  it("falla si el taller no tiene suscripción", async () => {
    const { service } = makeService(null);

    await expect(service.createCustomerPortalSession()).rejects.toThrow(MissingSubscriptionError);
    expect(createBillingPortalSession).not.toHaveBeenCalled();
  });

  it("falla con mensaje claro si el taller no tiene customer de Stripe", async () => {
    const { service } = makeService(makeSubscription({ stripeCustomerId: null }));

    await expect(service.createCustomerPortalSession()).rejects.toThrow(
      "Este taller todavía no tiene una suscripción en Stripe",
    );
    expect(createBillingPortalSession).not.toHaveBeenCalled();
  });
});

describe("BillingService.listWhatsappPackages", () => {
  it("lista los 3 tamaños con su precio real de Stripe", async () => {
    const prices: Record<string, string> = {
      whatsapp_pack_500: "230.84",
      whatsapp_pack_1000: "404.84",
      whatsapp_pack_2500: "926.84",
    };
    const { service } = makeService(makeSubscription(), (key) => ({
      stripePriceId: `price_${key}`,
      amount: prices[key],
    }));

    await expect(service.listWhatsappPackages()).resolves.toEqual([
      { size: 500, price: "230.84", currency: "MXN" },
      { size: 1000, price: "404.84", currency: "MXN" },
      { size: 2500, price: "926.84", currency: "MXN" },
    ]);
  });

  it("marca el precio como null cuando el price no está configurado", async () => {
    const { service } = makeService(makeSubscription(), () => null);

    await expect(service.listWhatsappPackages()).resolves.toEqual([
      { size: 500, price: null, currency: "MXN" },
      { size: 1000, price: null, currency: "MXN" },
      { size: 2500, price: null, currency: "MXN" },
    ]);
  });
});

describe("BillingService con tenant de Colombia (Wompi)", () => {
  it("selectPlan la primera vez inicia el trial de 14 días sin tarjeta ni Stripe", async () => {
    const { service, subscriptionDao } = makeService(wompiSubscription());

    const url = await service.selectPlan("basico", "month");

    expect(url).toMatch(/\/platform\/subscription\?trial=started$/);
    expect(createSubscriptionCheckoutSession).not.toHaveBeenCalled();
    expect(subscriptionDao.update).toHaveBeenCalledWith(
      "sub-1",
      expect.objectContaining({ status: "trialing", trialStartedAt: expect.any(Date) }),
    );
    expect(subscriptionDao.update).toHaveBeenCalledWith("sub-1", {
      planId: "plan-1",
      billingInterval: "month",
    });
  });

  it("las cards de planes muestran precios COP de Wompi, nunca los MXN de Stripe", async () => {
    const cop: Record<string, string> = {
      plan_basico_monthly: "53431.00",
      plan_basico_yearly: "534310.00",
    };
    const { service } = makeService(
      wompiSubscription(),
      (key) => ({ stripePriceId: `price_${key}`, amount: "288.84" }),
      (key) => (cop[key] ? { amount: cop[key] } : null),
    );

    await expect(service.listPublicPlans()).resolves.toEqual([
      expect.objectContaining({
        key: "basico",
        monthlyPrice: "53431.00",
        yearlyPrice: "534310.00",
        currency: "COP",
      }),
    ]);
  });

  it("los paquetes de WhatsApp muestran precios COP de Wompi", async () => {
    const { service } = makeService(
      wompiSubscription(),
      () => ({ stripePriceId: "price_x", amount: "230.84" }),
      (key) => (key === "whatsapp_pack_500" ? { amount: "41531.00" } : null),
    );

    await expect(service.listWhatsappPackages()).resolves.toEqual([
      { size: 500, price: "41531.00", currency: "COP" },
      { size: 1000, price: null, currency: "COP" },
      { size: 2500, price: null, currency: "COP" },
    ]);
  });

  it("el portal rechaza con 503 sin tocar Stripe", async () => {
    const { service } = makeService(wompiSubscription());

    await expect(service.createCustomerPortalSession()).rejects.toThrow(
      "El portal de pagos en Colombia todavía no está disponible",
    );
    expect(createBillingPortalSession).not.toHaveBeenCalled();
  });
});

describe("BillingService: URLs de retorno por dominio de país", () => {
  beforeEach(() => {
    vi.stubEnv("CLIENT_URL", "https://app.repairops.com.mx");
    vi.stubEnv("CLIENT_URL_CO", "https://app.repairops.com.co");
    vi.stubEnv("CLIENT_URL_MX", "https://app.repairops.com.mx");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["app.repairops.com.co", "https://app.repairops.com.co"],
    ["app.repairops.com.mx", "https://app.repairops.com.mx"],
  ])("selectPlan con Host %s vuelve a %s", async (host, base) => {
    const { service } = makeService(makeSubscription());

    await service.selectPlan("basico", "month", host);

    expect(createSubscriptionCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        successUrl: `${base}/home?trial=started`,
        cancelUrl: `${base}/identity/onboarding/plan`,
      }),
    );
  });

  it.each([
    ["app.repairops.com.co", "https://app.repairops.com.co"],
    ["app.repairops.com.mx", "https://app.repairops.com.mx"],
  ])("el paquete de WhatsApp con Host %s vuelve a %s", async (host, base) => {
    const { service } = makeService(makeSubscription());

    await service.createWhatsappPackageCheckout(500, host);

    expect(createOneTimeCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        successUrl: `${base}/messaging/whatsapp?paquete=comprado`,
        cancelUrl: `${base}/messaging/whatsapp?paquete=cancelado`,
      }),
    );
  });

  it.each([
    ["app.repairops.com.co", "https://app.repairops.com.co"],
    ["app.repairops.com.mx", "https://app.repairops.com.mx"],
  ])("el portal de Stripe con Host %s vuelve a %s", async (host, base) => {
    const { service } = makeService(makeSubscription());

    await service.createCustomerPortalSession(host);

    expect(createBillingPortalSession).toHaveBeenCalledWith({
      stripeCustomerId: "cus_test",
      returnUrl: `${base}/home`,
    });
  });

  it("con un Host que no es de país usa CLIENT_URL", async () => {
    const { service } = makeService(makeSubscription());

    await service.createCustomerPortalSession("app.repairops.com.mx");

    expect(createBillingPortalSession).toHaveBeenCalledWith(
      expect.objectContaining({ returnUrl: "https://app.repairops.com.mx/home" }),
    );
  });
});
