import "reflect-metadata";
import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { AuditLog } from "../../../../src/core/audit/entities/audit-log.entity.js";
import { AuditLogDao } from "../../../../src/core/audit/daos/audit-log.dao.js";
import { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import { BillingAccount } from "../../../../src/app_platform/billing/entities/billing-account.entity.js";
import { BillingMethodRequest } from "../../../../src/app_platform/billing/entities/billing-method-request.entity.js";
import { BillingMethodRequestDao } from "../../../../src/app_platform/billing/daos/billing-method-request.dao.js";
import { logger } from "../../../../src/core/logging/logger.js";
import { BillingCharge } from "../../../../src/app_platform/billing/entities/billing-charge.entity.js";
import { BillingInbox } from "../../../../src/app_platform/billing/entities/billing-inbox.entity.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { CatalogApplication } from "../../../../src/app_platform/billing/entities/catalog-application.entity.js";
import { CatalogItem } from "../../../../src/app_platform/billing/entities/catalog-item.entity.js";
import { Plan } from "../../../../src/app_platform/billing/entities/plan.entity.js";
import { Subscription } from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import { TenantFiscalProfile } from "../../../../src/app_platform/billing/entities/tenant-fiscal-profile.entity.js";
import { User } from "../../../../src/identity/auth/entities/user.entity.js";
import { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";
import { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { BillingChargeDao } from "../../../../src/app_platform/billing/daos/billing-charge.dao.js";
import { BillingInboxDao } from "../../../../src/app_platform/billing/daos/billing-inbox.dao.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { CatalogApplicationDao } from "../../../../src/app_platform/billing/daos/catalog-application.dao.js";
import { CatalogDao } from "../../../../src/app_platform/billing/daos/catalog.dao.js";
import { PlanDao } from "../../../../src/app_platform/billing/daos/plan.dao.js";
import { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import { TenantFiscalProfileDao } from "../../../../src/app_platform/billing/daos/tenant-fiscal-profile.dao.js";
import { CatalogSyncService } from "../../../../src/app_platform/billing/catalog/catalog-sync.service.js";
import type { CatalogSnapshotClient } from "../../../../src/app_platform/billing/catalog/catalog-snapshot.client.js";
import type { BillingMessaging } from "../../../../src/app_platform/billing/messaging/billing-messaging.js";
import type { PaymentsClient } from "../../../../src/app_platform/billing/clients/payments.client.js";
import { PaymentsApiError } from "../../../../src/app_platform/billing/errors/payments-api.error.js";
import { PaymentsUnavailableError } from "../../../../src/app_platform/billing/errors/payments-unavailable.error.js";
import { FiscalProfileService } from "../../../../src/app_platform/billing/services/fiscal-profile.service.js";
import { NoopFiscalProfileSavedHook } from "../../../../src/app_platform/billing/services/fiscal-profile-saved.hook.js";
import { BillingGateService } from "../../../../src/app_platform/billing/services/billing-gate.service.js";
import { BillingCommandsService } from "../../../../src/app_platform/billing/services/billing-commands.service.js";
import { BillingCatalogService } from "../../../../src/app_platform/billing/services/billing-catalog.service.js";
import { PaymentMethodService } from "../../../../src/app_platform/billing/services/payment-method.service.js";
import { BillingService } from "../../../../src/app_platform/billing/services/billing.service.js";
import { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import { PaymentResultsHandler } from "../../../../src/app_platform/billing/services/payment-results.handler.js";
import { BillingController } from "../../../../src/app_platform/billing/controllers/billing.controller.js";
import { PaymentMethodController } from "../../../../src/app_platform/billing/controllers/payment-method.controller.js";
import { createBillingRouter } from "../../../../src/app_platform/billing/routes/billing.routes.js";
import { ChargeResultService } from "../../../../src/app_platform/billing/services/charge-result.service.js";
import { NoopChargeAppliedHook } from "../../../../src/app_platform/billing/services/charge-applied.hook.js";
import { WhatsappMessagePackageDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-message-package.dao.js";
import { WhatsappMessagePackage } from "../../../../src/messaging/whatsapp/entities/whatsapp-message-package.entity.js";
import { BillingStateService } from "../../../../src/app_platform/billing/services/billing-state.service.js";
import { setupStaff } from "../../../support/staff.js";

vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

const ENV = [
  "PAYMENTS_API_URL",
  "PAYMENTS_API_KEY",
  "PAYMENTS_RABBITMQ_URL",
  "INVOICING_RABBITMQ_URL",
  "CATALOG_API_URL",
  "CATALOG_API_KEY",
  "CATALOG_RABBITMQ_URL",
];

const ITEMS: [string, "plan" | "package", string, number][] = [
  ["basico-month", "plan", "100.00", 14],
  ["basico-year", "plan", "1000.00", 14],
  ["cadena-month", "plan", "300.00", 14],
  ["extra-user", "package", "10.05", 0],
  ["extra-branch", "package", "20.00", 0],
  ["whatsapp-500", "package", "50.00", 0],
];

const price = (amount: string) => ({
  id: randomUUID(),
  country: "MX",
  currency: "MXN",
  amount,
  minAmount: null,
  maxAmount: null,
  taxCode: "01",
  taxRate: "16.00",
  unitMeasureCode: "94",
  validFrom: "2020-01-01T00:00:00.000Z",
});

const base = Date.now();
let next = 0;
const repo = <T extends object>(entity: new () => T) => AppDataSource.getRepository(entity);

const payments = {
  preparePaymentMethod: vi.fn(),
  registerPaymentMethod: vi.fn(),
  refreshPaymentMethod: vi.fn(),
  listPaymentMethods: vi.fn(),
  getSubscription: vi.fn(),
};

interface Workshop {
  id: string;
  publicId: string;
  token: string;
  cashier: string;
  customerId: string | null;
}

interface WorkshopOptions {
  plan?: string;
  status?: string;
  profile?: boolean;
  customer?: boolean;
  account?: Partial<BillingAccount>;
  subscription?: Partial<Subscription>;
}

async function workshop(options: WorkshopOptions = {}): Promise<Workshop> {
  const id = `${base}${next++}`;
  const { tokens } = await setupStaff(AppDataSource, id, ["owner", "cashier"]);
  const { publicId } = await repo(Tenant).findOneByOrFail({ id });
  const plan = options.plan ? await repo(Plan).findOneByOrFail({ key: options.plan as never }) : null;
  await repo(Subscription).insert({
    tenantId: id,
    planId: plan?.id ?? null,
    status: (options.status ?? "incomplete") as never,
    ...options.subscription,
  });
  if (options.profile !== false) {
    await repo(TenantFiscalProfile).insert({
      tenantId: id,
      country: "MX",
      personType: "natural",
      identification: "GODE561231GR8",
      legalName: "Taller de ejemplo",
      taxRegime: "612",
      postalCode: "06700",
      email: "facturas@example.com",
    });
  }
  const customerId = options.customer === false ? null : randomUUID();
  await repo(BillingAccount).insert({ tenantId: id, customerId, ...options.account });
  return { id, publicId, token: tokens["owner"], cashier: tokens["cashier"], customerId };
}

const customerRegistered = (shop: Workshop) => ({
  version: 1 as const,
  messageId: randomUUID(),
  type: "request.registered",
  occurredAt: new Date().toISOString(),
  data: {
    requestId: randomUUID(),
    repeated: false,
    resourceType: "customer",
    resource: { id: randomUUID(), references: { repairops: shop.publicId } },
  },
});

const outboxOf = (tenantId: string) =>
  repo(BillingOutbox).find({ where: { tenantId }, order: { id: "ASC" } });
const accountOf = (tenantId: string) => repo(BillingAccount).findOneByOrFail({ tenantId });

describe("comandos de cobro", () => {
  let app: express.Express;
  let handler: PaymentResultsHandler;

  beforeAll(async () => {
    await AppDataSource.initialize();
    ENV.forEach((name) => vi.stubEnv(name, "x"));
    await repo(CatalogApplication).clear();
    await repo(CatalogApplication).insert({
      name: "repairops",
      active: true,
      issuerByCountry: {},
      countriesWithoutInvoicing: [],
      version: 1,
    });
    for (const [itemCode, kind, amount, trialDays] of ITEMS) {
      await repo(CatalogItem).delete({ itemCode });
      await repo(CatalogItem).insert({
        itemCode,
        kind,
        name: itemCode,
        active: true,
        period: kind === "plan" ? (itemCode.endsWith("year") ? "year" : "month") : null,
        trialDays,
        limits: kind === "plan" ? { maxUsers: 5, maxBranches: 1, whatsappMonthlyQuota: 300 } : {},
        prices: [price(amount)],
        version: 1,
      });
    }

    const audit = new AuditLogService(new AuditLogDao(repo(AuditLog)));
    const accounts = new BillingAccountDao(repo(BillingAccount));
    const outbox = new BillingOutboxDao(repo(BillingOutbox));
    const charges = new BillingChargeDao(repo(BillingCharge));
    const subscriptions = new SubscriptionDao(repo(Subscription));
    const plans = new PlanDao(repo(Plan));
    const applications = new CatalogApplicationDao(repo(CatalogApplication));
    const catalog = new CatalogDao(repo(CatalogItem), applications);
    const sync = new CatalogSyncService(
      catalog,
      applications,
      plans,
      {} as CatalogSnapshotClient,
      {} as BillingMessaging,
    );
    const profiles = new FiscalProfileService(
      new TenantFiscalProfileDao(repo(TenantFiscalProfile)),
      accounts,
      outbox,
      repo(Tenant),
      audit,
      new NoopFiscalProfileSavedHook(),
    );
    const client = payments as unknown as PaymentsClient;
    const gate = new BillingGateService(sync, subscriptions);
    const commands = new BillingCommandsService(
      gate,
      profiles,
      catalog,
      accounts,
      outbox,
      charges,
      client,
      audit,
    );
    const limits = new PlanLimitService(
      subscriptions,
      new UserDao(repo(User)),
      new BranchDao(repo(Branch)),
    );
    const controller = new BillingController(
      new BillingService(plans, subscriptions, limits, accounts),
      {} as never,
      commands,
      new BillingCatalogService(catalog, plans, subscriptions),
      new BillingStateService(accounts, outbox, charges),
    );
    const methods = new PaymentMethodController(
      new PaymentMethodService(
        gate,
        profiles,
        accounts,
        new BillingMethodRequestDao(repo(BillingMethodRequest)),
        client,
        audit,
      ),
    );
    handler = new PaymentResultsHandler(
      new BillingInboxDao(repo(BillingInbox)),
      outbox,
      accounts,
      subscriptions,
      plans,
      repo(Tenant),
      new ChargeResultService(
        accounts,
        charges,
        subscriptions,
        new WhatsappMessagePackageDao(repo(WhatsappMessagePackage)),
        new NoopChargeAppliedHook(),
      ),
      { notifyOwners: async () => undefined } as never,
    );
    app = express();
    app.use(express.json());
    app.use(
      "/api/v1/billing",
      createBillingRouter(controller, { get: () => undefined, save: () => undefined } as never, methods),
    );
  });

  beforeEach(() => {
    Object.values(payments).forEach((fn) => fn.mockReset());
    ENV.forEach((name) => vi.stubEnv(name, "x"));
  });

  afterAll(async () => {
    for (const [itemCode] of ITEMS) await repo(CatalogItem).delete({ itemCode });
    await repo(CatalogApplication).clear();
    vi.unstubAllEnvs();
    await AppDataSource.destroy();
  });

  const get = (shop: Workshop, path: string, token = shop.token) =>
    request(app).get(`/api/v1/billing${path}`).set("Authorization", `Bearer ${token}`);
  const post = (shop: Workshop, path: string, body: object = {}, key: string = randomUUID()) =>
    request(app)
      .post(`/api/v1/billing${path}`)
      .set("Authorization", `Bearer ${shop.token}`)
      .set("Idempotency-Key", key)
      .send(body);
  const select = (shop: Workshop, planKey = "basico", key?: string) =>
    post(shop, "/select-plan", { planKey, billingInterval: "month" }, key);

  it("toda ruta POST exige una Idempotency-Key UUID", async () => {
    const shop = await workshop();
    for (const key of ["", "no-es-uuid"]) {
      const res = await post(shop, "/extras/checkout", { kind: "user", quantity: 1 }, key);
      expect(res.status).toBe(400);
    }
    expect(await outboxOf(shop.id)).toHaveLength(0);
  });

  it("select-plan sin perfil: 422 FISCAL_PROFILE_REQUIRED y outbox vacío", async () => {
    const shop = await workshop({ profile: false });
    const res = await select(shop);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("FISCAL_PROFILE_REQUIRED");
    expect(await outboxOf(shop.id)).toHaveLength(0);
  });

  it("select-plan sin suscripción: subscription.create con la prueba del catálogo", async () => {
    const shop = await workshop({ account: { checkoutUrl: "https://example.com/viejo" } });
    const key = randomUUID();
    const res = await select(shop, "basico", key);
    expect(res.status).toBe(202);
    const [message, ...rest] = await outboxOf(shop.id);
    expect(rest).toHaveLength(0);
    expect(message).toMatchObject({
      type: "subscription.create",
      target: "payments",
      idempotencyKey: `select-plan:${shop.publicId}:${key}`,
      payload: { customerId: shop.customerId, planCode: "basico-month", trialDays: 14 },
    });
    expect((await accountOf(shop.id)).subscriptionId).toBeNull();
    const [log] = await repo(AuditLog).find({ where: { tenantId: shop.id } });
    expect(log).toMatchObject({ action: "billing.plan_selected" });
  });

  it("repetir select-plan con la misma clave no encola otro, y con otro plan es 409", async () => {
    const shop = await workshop();
    const key = randomUUID();
    await select(shop, "basico", key).expect(202);
    await select(shop, "basico", key).expect(202);
    const other = await select(shop, "cadena", key);
    expect(other.status).toBe(409);
    expect(other.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const second = await select(shop, "cadena");
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("SUBSCRIPTION_IN_PROGRESS");
    expect(await outboxOf(shop.id)).toHaveLength(1);
  });

  it("un subscription.create sin respuesta sigue bloqueando pasados 15 minutos y se avisa", async () => {
    const shop = await workshop();
    const age = (minutes: number) =>
      repo(BillingOutbox).update(
        { tenantId: shop.id },
        { status: "sent", createdAt: new Date(Date.now() - minutes * 60_000) },
      );
    const warn = vi.spyOn(logger, "warn");
    const lost = () => warn.mock.calls.filter(([text]) => String(text).includes("sin respuesta"));
    await select(shop).expect(202);

    await age(14);
    expect((await select(shop, "cadena")).body.code).toBe("SUBSCRIPTION_IN_PROGRESS");
    expect(lost()).toHaveLength(0);

    await age(16);
    expect((await select(shop, "cadena")).body.code).toBe("SUBSCRIPTION_IN_PROGRESS");
    const [message, ...rest] = await outboxOf(shop.id);
    expect(rest).toHaveLength(0);
    expect(lost()).toEqual([[expect.any(String), { messageIds: [message.messageId] }]]);
    warn.mockRestore();
  });

  it.each([
    ["DUPLICATE_SUBSCRIPTION", 409, "DUPLICATE_SUBSCRIPTION"],
    ["INVALID_REQUEST", 422, "INVALID_REQUEST"],
    ["Sin confirmación del broker", 409, "REQUEST_FAILED"],
  ])("repetir la clave de un mensaje fallido (%s) responde su error", async (lastError, status, code) => {
    const shop = await workshop();
    const key = randomUUID();
    await select(shop, "basico", key).expect(202);
    await repo(BillingOutbox).update({ tenantId: shop.id }, { status: "failed", lastError });
    const res = await select(shop, "basico", key);
    expect([res.status, res.body.code]).toEqual([status, code]);
    expect(res.body.error).not.toContain("broker");
    expect(await outboxOf(shop.id)).toHaveLength(1);
  });

  it("si falló el pago de un cambio de plan vencido, repetir la clave lo informa", async () => {
    const shop = await workshop({
      status: "past_due",
      plan: "basico",
      account: { subscriptionId: randomUUID() },
    });
    const key = randomUUID();
    await select(shop, "cadena", key).expect(202);
    await repo(BillingOutbox).update(
      { tenantId: shop.id, type: "subscription.pay" },
      { status: "failed", lastError: "NOTHING_DUE" },
    );
    expect((await select(shop, "cadena", key)).body.code).toBe("NOTHING_DUE");
  });

  it("repetir el plan que ya esperaba no escribe otra bitácora", async () => {
    const shop = await workshop({ customer: false });
    await select(shop).expect(202);
    await select(shop).expect(202);
    expect(await repo(AuditLog).countBy({ tenantId: shop.id })).toBe(1);
    await select(shop, "cadena").expect(202);
    expect(await repo(AuditLog).countBy({ tenantId: shop.id })).toBe(2);
  });

  it("con prueba local en curso conserva su fin y con una anterior no regala otra", async () => {
    const end = new Date(Date.now() + 5 * 86_400_000);
    const trialing = await workshop({
      status: "trialing",
      plan: "basico",
      subscription: { currentPeriodEnd: end, trialStartedAt: new Date() },
    });
    await select(trialing).expect(202);
    const [first] = await outboxOf(trialing.id);
    expect(first.payload).toHaveProperty("trialEndsAt");
    expect(first.payload).not.toHaveProperty("trialDays");

    const lapsed = await workshop({
      status: "incomplete",
      subscription: { trialStartedAt: new Date("2025-01-01T00:00:00Z") },
    });
    await select(lapsed).expect(202);
    expect((await outboxOf(lapsed.id))[0].payload).toMatchObject({ trialDays: 0 });
  });

  it("select-plan sin customer: queda esperando y se encola al llegar el customer", async () => {
    const shop = await workshop({ customer: false });
    await select(shop).expect(202);
    expect(await outboxOf(shop.id)).toHaveLength(0);
    expect((await accountOf(shop.id)).pendingPlanCode).toBe("basico-month");

    await handler.handle(customerRegistered(shop));
    const [message] = await outboxOf(shop.id);
    expect(message).toMatchObject({
      type: "subscription.create",
      payload: { planCode: "basico-month" },
    });
  });

  it("plan esperando de un taller que ya tuvo prueba: se encola sin otra", async () => {
    const shop = await workshop({
      customer: false,
      subscription: { trialStartedAt: new Date("2025-01-01T00:00:00Z") },
    });
    await select(shop).expect(202);
    await handler.handle(customerRegistered(shop));
    expect((await outboxOf(shop.id))[0].payload).toMatchObject({ trialDays: 0 });
  });

  it.each(["trialing", "active"])("select-plan en %s usa change_plan con period_end", async (status) => {
    const subscriptionId = randomUUID();
    const shop = await workshop({ status, plan: "basico", account: { subscriptionId } });
    await select(shop, "cadena").expect(202);
    const messages = await outboxOf(shop.id);
    expect(messages.map(({ type, payload }) => [type, payload])).toEqual([
      ["subscription.change_plan", { subscriptionId, planCode: "cadena-month", proration: "period_end" }],
    ]);
    expect((await accountOf(shop.id)).subscriptionId).toBe(subscriptionId);
  });

  it("select-plan en past_due cambia de plan y paga en checkout", async () => {
    const subscriptionId = randomUUID();
    const shop = await workshop({ status: "past_due", plan: "basico", account: { subscriptionId } });
    await select(shop, "cadena").expect(202);
    const messages = await outboxOf(shop.id);
    expect(messages.map(({ type }) => type)).toEqual([
      "subscription.change_plan",
      "subscription.pay",
    ]);
    expect(messages[0].payload).toEqual({
      subscriptionId,
      planCode: "cadena-month",
      proration: "none",
    });
    expect(messages[1].payload).toMatchObject({ subscriptionId, channel: "checkout" });
    expect(payments.getSubscription).not.toHaveBeenCalled();
  });

  it("select-plan con la suscripción cancelada en pagos crea otra, sin prueba", async () => {
    const subscriptionId = randomUUID();
    const shop = await workshop({ status: "canceled", plan: "basico", account: { subscriptionId } });
    payments.getSubscription.mockResolvedValue({ status: "canceled" });
    await select(shop).expect(202);
    expect(payments.getSubscription).toHaveBeenCalledWith(subscriptionId);
    const [message] = await outboxOf(shop.id);
    expect(message).toMatchObject({
      type: "subscription.create",
      payload: { planCode: "basico-month", trialDays: 0 },
    });
    expect((await accountOf(shop.id)).subscriptionId).toBeNull();
  });

  it("select-plan con la suscripción vencida en pagos la reactiva", async () => {
    const shop = await workshop({
      status: "canceled",
      plan: "basico",
      account: { subscriptionId: randomUUID() },
    });
    payments.getSubscription.mockResolvedValue({ status: "expired" });
    await select(shop).expect(202);
    expect((await outboxOf(shop.id)).map(({ type }) => type)).toEqual([
      "subscription.change_plan",
      "subscription.pay",
    ]);
  });

  it("pending-payment, cancel y resume mandan la suscripción de la cuenta, no la del cuerpo", async () => {
    const subscriptionId = randomUUID();
    const shop = await workshop({ status: "active", plan: "basico", account: { subscriptionId } });
    for (const path of ["/pending-payment", "/renewal/cancel", "/renewal/resume"]) {
      await post(shop, path, { subscriptionId: randomUUID() }).expect(404);
      await post(shop, path).expect(202);
    }
    expect((await outboxOf(shop.id)).map(({ type, payload }) => [type, payload])).toEqual([
      ["subscription.pay", expect.objectContaining({ subscriptionId, channel: "checkout" })],
      ["subscription.cancel", { subscriptionId, atPeriodEnd: true }],
      ["subscription.resume", { subscriptionId }],
    ]);
    expect(await repo(AuditLog).countBy({ tenantId: shop.id })).toBe(3);
  });

  it("sin suscripción en pagos, cancelar responde 409", async () => {
    const shop = await workshop();
    const res = await post(shop, "/renewal/cancel");
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("NO_SUBSCRIPTION");
  });

  it("la misma Idempotency-Key dos veces: un solo charge.create; otra clave, otro", async () => {
    const shop = await workshop({ status: "active", plan: "basico" });
    const key = randomUUID();
    const body = { kind: "user", quantity: 3 };
    await post(shop, "/extras/checkout", body, key).expect(202);
    await post(shop, "/extras/checkout", body, key).expect(202);
    expect(await outboxOf(shop.id)).toHaveLength(1);
    await post(shop, "/extras/checkout", body).expect(202);
    const messages = await outboxOf(shop.id);
    expect(messages).toHaveLength(2);
    expect(messages[0].payload).toMatchObject({
      customerId: shop.customerId,
      itemCode: "extra-user",
      quantity: 3,
      channel: "checkout",
    });
  });

  it.each([0, 1001, 1.5, "3"])("extras quantity %s: 400", async (quantity) => {
    const shop = await workshop();
    const res = await post(shop, "/extras/checkout", { kind: "user", quantity });
    expect(res.status).toBe(400);
    expect(await outboxOf(shop.id)).toHaveLength(0);
  });

  it("paquete de 500 mensajes encola whatsapp-500; 700 es 400", async () => {
    const shop = await workshop();
    await post(shop, "/whatsapp-packages/500/checkout").expect(202);
    expect((await outboxOf(shop.id))[0].payload).toMatchObject({
      itemCode: "whatsapp-500",
      channel: "checkout",
    });
    await post(shop, "/whatsapp-packages/700/checkout").expect(400);
    const unsold = await post(shop, "/whatsapp-packages/1000/checkout");
    expect(unsold.body.code).toBe("ITEM_NOT_AVAILABLE");
  });

  it("sin cliente en pagos, comprar responde 409 CUSTOMER_PENDING", async () => {
    const shop = await workshop({ customer: false });
    const res = await post(shop, "/extras/checkout", { kind: "user", quantity: 1 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("CUSTOMER_PENDING");
  });

  it("el taller del plan platform recibe 409 en toda ruta de cobro", async () => {
    const shop = await workshop({ plan: "platform", status: "active" });
    const calls: [string, object][] = [
      ["/select-plan", { planKey: "basico", billingInterval: "month" }],
      ["/pending-payment", {}],
      ["/renewal/cancel", {}],
      ["/renewal/resume", {}],
      ["/whatsapp-packages/500/checkout", {}],
      ["/extras/checkout", { kind: "user", quantity: 1 }],
      ["/payment-method/prepare", {}],
      ["/payment-method", { data: {} }],
      [`/payment-method/${randomUUID()}/refresh`, {}],
    ];
    for (const [path, body] of calls) {
      const res = await post(shop, path, body);
      expect([path, res.status, res.body.code]).toEqual([path, 409, "PLATFORM_PLAN"]);
    }
  });

  it("sin configuración de cobro responde 503 y las lecturas locales siguen", async () => {
    const shop = await workshop({ plan: "basico", status: "active" });
    vi.stubEnv("PAYMENTS_API_KEY", "");
    const res = await post(shop, "/extras/checkout", { kind: "user", quantity: 1 });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("BILLING_UNAVAILABLE");
    await get(shop, "/payment-method").expect(503);
    await get(shop, "/plan").expect(200);
    expect(payments.listPaymentMethods).not.toHaveBeenCalled();
  });

  it("GET /plan informa customerReady, checkoutUrl vigente y processing", async () => {
    const shop = await workshop({
      plan: "basico",
      status: "active",
      account: {
        checkoutUrl: "https://example.com/pagar",
        checkoutExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    const before = await get(shop, "/plan");
    expect(before.body).toMatchObject({
      customerReady: true,
      checkoutUrl: "https://example.com/pagar",
      processing: false,
    });
    await post(shop, "/extras/checkout", { kind: "user", quantity: 1 }).expect(202);
    const after = await get(shop, "/plan");
    expect(after.body).toMatchObject({ checkoutUrl: null, processing: true });
  });

  it("public-plans, whatsapp-packages y extras salen del catálogo con impuesto", async () => {
    const shop = await workshop({ plan: "basico", status: "active" });
    const plans = await get(shop, "/public-plans");
    expect(plans.body).toContainEqual({
      key: "basico",
      name: "Básico",
      maxUsers: 5,
      maxBranches: 1,
      whatsappMonthlyQuota: 300,
      monthlyPrice: "116.00",
      yearlyPrice: "1160.00",
      currency: "MXN",
    });
    expect((await get(shop, "/whatsapp-packages")).body).toEqual([
      { size: 500, price: "58.00", currency: "MXN" },
      { size: 1000, price: null, currency: "MXN" },
      { size: 2500, price: null, currency: "MXN" },
    ]);
    expect((await get(shop, "/extras")).body).toEqual([
      { kind: "user", price: "11.66", currency: "MXN" },
      { kind: "branch", price: "23.20", currency: "MXN" },
    ]);
  });

  describe("método de pago", () => {
    const method = (customerId: string, extra: Record<string, unknown> = {}) => ({
      id: randomUUID(),
      customerId,
      country: "MX",
      gateway: "product-a",
      brand: "VISA",
      last4: "4242",
      expiryMonth: "01",
      expiryYear: "30",
      autoCharge: true,
      status: "available",
      failureReason: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      ...extra,
    });

    it("prepare, registro y consulta usan el cliente del taller y no lo devuelven", async () => {
      const shop = await workshop();
      const stored = method(shop.customerId!);
      payments.preparePaymentMethod.mockResolvedValue({ type: "hosted_page", data: {} });
      payments.registerPaymentMethod.mockResolvedValue(stored);
      payments.listPaymentMethods.mockResolvedValue([stored]);
      await post(shop, "/payment-method/prepare", { customerId: randomUUID() }).expect(404);
      await post(shop, "/payment-method/prepare").expect(200);
      expect(payments.preparePaymentMethod).toHaveBeenCalledWith(shop.customerId, expect.any(String));
      const created = await post(shop, "/payment-method", { data: { token: "tok_test" } });
      expect(created.status).toBe(201);
      expect(payments.registerPaymentMethod).toHaveBeenCalledWith(shop.customerId, {
        token: "tok_test",
      });
      const current = await get(shop, "/payment-method");
      expect(current.body.paymentMethod).toMatchObject({ id: stored.id, last4: "4242" });
      expect(current.body.paymentMethod).not.toHaveProperty("customerId");
      expect(created.body).not.toHaveProperty("customerId");
      const [log] = await repo(AuditLog).find({ where: { tenantId: shop.id } });
      expect(JSON.stringify(log)).not.toContain("tok_test");
    });

    it("el doble envío de un registro llama a pagos una sola vez", async () => {
      const shop = await workshop();
      const stored = method(shop.customerId!);
      payments.listPaymentMethods.mockResolvedValue([stored]);
      let finish!: () => void;
      payments.registerPaymentMethod.mockImplementation(
        () => new Promise((resolve) => (finish = () => resolve(stored))),
      );
      const key = randomUUID();
      const body = { data: { token: "tok_test" } };
      const first = post(shop, "/payment-method", body, key).then((res) => res);
      await vi.waitFor(() => expect(payments.registerPaymentMethod).toHaveBeenCalled());
      const concurrent = await post(shop, "/payment-method", body, key);
      expect([concurrent.status, concurrent.body.code]).toEqual([409, "REQUEST_IN_PROGRESS"]);
      finish();
      expect((await first).status).toBe(201);

      payments.refreshPaymentMethod.mockResolvedValue(stored);
      const repeated = await post(shop, "/payment-method", body, key);
      expect([repeated.status, repeated.body.id]).toEqual([201, stored.id]);
      const other = await post(shop, "/payment-method", { data: { token: "otro" } }, key);
      expect(other.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
      expect(payments.registerPaymentMethod).toHaveBeenCalledTimes(1);
      expect(await repo(AuditLog).countBy({ tenantId: shop.id })).toBe(1);
    });

    it("un registro que falla libera la clave", async () => {
      const shop = await workshop();
      const key = randomUUID();
      payments.registerPaymentMethod
        .mockRejectedValueOnce(new PaymentsUnavailableError())
        .mockResolvedValueOnce(method(shop.customerId!));
      await post(shop, "/payment-method", { data: {} }, key).expect(503);
      await post(shop, "/payment-method", { data: {} }, key).expect(201);
    });

    it("la clave de un taller no afecta a la de otro", async () => {
      const [a, b] = [await workshop(), await workshop()];
      const key = randomUUID();
      payments.registerPaymentMethod
        .mockResolvedValueOnce(method(a.customerId!))
        .mockResolvedValueOnce(method(b.customerId!));
      await post(a, "/payment-method", { data: {} }, key).expect(201);
      await post(b, "/payment-method", { data: {} }, key).expect(201);
      expect(payments.registerPaymentMethod).toHaveBeenCalledTimes(2);
    });

    it("refresh de un methodId ajeno: 404 sin llamar a refresh", async () => {
      const shop = await workshop();
      payments.listPaymentMethods.mockResolvedValue([method(shop.customerId!)]);
      await post(shop, `/payment-method/${randomUUID()}/refresh`).expect(404);
      await post(shop, "/payment-method/1/refresh").expect(404);
      expect(payments.refreshPaymentMethod).not.toHaveBeenCalled();
    });

    it("refresh del método propio devuelve su estado", async () => {
      const shop = await workshop();
      const stored = method(shop.customerId!, { status: "pending_authentication" });
      payments.listPaymentMethods.mockResolvedValue([stored]);
      payments.refreshPaymentMethod.mockResolvedValue({ ...stored, status: "available" });
      const res = await post(shop, `/payment-method/${stored.id}/refresh`);
      expect(res.body).toMatchObject({ id: stored.id, status: "available" });
    });

    it.each([
      [new PaymentsApiError(401, "UNAUTHORIZED", "clave mala"), 503, "BILLING_UNAVAILABLE"],
      [new PaymentsApiError(403, "FORBIDDEN"), 503, "BILLING_UNAVAILABLE"],
      [new PaymentsApiError(422, "INVALID_TOKEN", "texto de pagos"), 422, "INVALID_TOKEN"],
      [new PaymentsUnavailableError(), 503, "PAYMENTS_UNAVAILABLE"],
    ])("error de pagos %#: %s", async (error, status, code) => {
      const shop = await workshop();
      payments.registerPaymentMethod.mockRejectedValue(error);
      const res = await post(shop, "/payment-method", { data: {} });
      expect([res.status, res.body.code]).toEqual([status, code]);
      expect(res.body.error).not.toMatch(/clave mala|texto de pagos/);
    });
  });

  it("aislamiento: lo que compra y lee A no toca ni muestra lo de B", async () => {
    const a = await workshop({
      plan: "basico",
      status: "active",
      account: { subscriptionId: randomUUID() },
    });
    const b = await workshop({
      plan: "basico",
      status: "active",
      account: {
        subscriptionId: randomUUID(),
        checkoutUrl: "https://example.com/de-b",
      },
    });
    const key = randomUUID();
    const extra = { kind: "user", quantity: 1 };
    await post(a, "/extras/checkout", { ...extra, customerId: b.customerId }).expect(404);
    await post(a, "/extras/checkout", extra, key).expect(202);
    expect((await outboxOf(a.id))[0].payload).toMatchObject({ customerId: a.customerId });
    expect(await outboxOf(b.id)).toHaveLength(0);
    expect((await accountOf(b.id)).checkoutUrl).toBe("https://example.com/de-b");
    expect((await get(a, "/plan")).body.checkoutUrl).toBeNull();
    expect((await get(b, "/plan")).body).toMatchObject({ processing: false });

    await post(b, "/extras/checkout", extra, key).expect(202);
    expect((await outboxOf(b.id))[0].payload).toMatchObject({ customerId: b.customerId });
  });

  it("el cajero no puede cobrar (403)", async () => {
    const shop = await workshop();
    await request(app)
      .post("/api/v1/billing/extras/checkout")
      .set("Authorization", `Bearer ${shop.cashier}`)
      .set("Idempotency-Key", randomUUID())
      .send({ kind: "user", quantity: 1 })
      .expect(403);
  });

  const result = (type: string, data: Record<string, unknown>, at = new Date().toISOString()) => ({
    version: 1 as const,
    messageId: randomUUID(),
    type,
    occurredAt: at,
    data,
  });

  const charge = (shop: Workshop, itemCode: string, extra: Record<string, unknown> = {}) => ({
    chargeId: randomUUID(),
    customerId: shop.customerId,
    chargeType: "one_off",
    itemCode,
    amount: "23.32",
    currency: "MXN",
    taxRate: "16.00",
    status: "pending",
    checkoutUrl: `https://pago.example.com/${itemCode}`,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    periodStartsAt: null,
    periodEndsAt: null,
    lines: [
      {
        itemCode,
        description: itemCode,
        quantity: "2",
        unitPrice: "10.05",
        taxCode: "01",
        taxRate: "16.00",
        unitMeasureCode: "94",
        totalIncludesTax: false,
      },
    ],
    ...extra,
  });

  const rejected = (requestId: string, code: string) =>
    result("request.invalid", { requestId, code, message: "detalle interno de pagos" });

  it("GET /plan expone country", async () => {
    const shop = await workshop();
    const { country } = await repo(Tenant).findOneByOrFail({ id: shop.id });
    expect((await get(shop, "/plan")).body.country).toBe(country);
  });

  it("GET /plan expone el último rechazo sin el texto de pagos y lo olvida tras un éxito", async () => {
    const a = await workshop({ plan: "basico", status: "active" });
    const b = await workshop();
    expect((await get(a, "/plan")).body.lastFailure).toBeNull();

    await post(a, "/extras/checkout", { kind: "user", quantity: 1 }).expect(202);
    const [first] = await outboxOf(a.id);
    await handler.handle(rejected(first.messageId, "NOTHING_DUE"));

    const failed = await get(a, "/plan");
    expect(failed.body.lastFailure).toEqual({
      operation: "extra",
      code: "NOTHING_DUE",
      at: expect.any(String),
    });
    expect(JSON.stringify(failed.body)).not.toContain("detalle interno");
    expect((await get(b, "/plan")).body.lastFailure).toBeNull();

    await post(a, "/extras/checkout", { kind: "branch", quantity: 1 }).expect(202);
    const second = (await outboxOf(a.id)).at(-1)!;
    await handler.handle(
      result("request.registered", {
        requestId: second.messageId,
        repeated: false,
        resourceType: "charge",
        resource: {},
      }),
    );
    expect((await get(a, "/plan")).body.lastFailure).toBeNull();
  });

  it("un fallo de envío se informa como REQUEST_FAILED, sin el texto del broker", async () => {
    const shop = await workshop();
    await post(shop, "/extras/checkout", { kind: "user", quantity: 1 }).expect(202);
    await repo(BillingOutbox).update(
      { tenantId: shop.id },
      { status: "failed", lastError: "ECONNREFUSED 10.0.0.1" },
    );
    expect((await get(shop, "/plan")).body.lastFailure?.code).toBe("REQUEST_FAILED");
  });

  it("GET /plan lista los cobros pendientes por pagar del taller", async () => {
    const a = await workshop({ plan: "basico", status: "active" });
    const b = await workshop();
    const subscription = charge(a, "basico-month", {
      chargeType: "subscription",
      periodStartsAt: "2027-01-01T00:00:00.000Z",
      periodEndsAt: "2027-02-01T00:00:00.000Z",
    });
    await handler.handle(result("charge.payment_required", subscription));
    await handler.handle(result("charge.payment_required", charge(a, "extra-user")));
    await handler.handle(
      result(
        "charge.payment_required",
        charge(a, "whatsapp-500", { expiresAt: "2020-01-01T00:00:00.000Z" }),
      ),
    );

    const { body } = await get(a, "/plan");
    expect(body.pendingCharges).toHaveLength(2);
    expect(body.pendingCharges).toContainEqual({
      chargeId: subscription.chargeId,
      kind: "subscription",
      itemCode: "basico-month",
      quantity: 2,
      amount: "23.32",
      currency: "MXN",
      periodStart: "2027-01-01T00:00:00.000Z",
      periodEnd: "2027-02-01T00:00:00.000Z",
      checkoutUrl: "https://pago.example.com/basico-month",
      expiresAt: subscription.expiresAt,
    });
    expect((await get(b, "/plan")).body.pendingCharges).toEqual([]);
  });

  it("GET /plan expone el último cobro que no es de suscripción, con su rechazo", async () => {
    const a = await workshop();
    const b = await workshop();
    const extra = charge(a, "extra-branch");
    await handler.handle(result("charge.payment_required", extra, "2026-06-01T00:00:00.000Z"));
    await handler.handle(
      result(
        "charge.failed",
        { ...extra, status: "declined", checkoutUrl: null, error: "Fondos insuficientes" },
        "2026-06-02T00:00:00.000Z",
      ),
    );
    await handler.handle(
      result(
        "charge.payment_required",
        charge(a, "basico-month", { chargeType: "subscription" }),
        "2026-06-03T00:00:00.000Z",
      ),
    );

    expect((await get(a, "/plan")).body.lastCharge).toEqual({
      itemCode: "extra-branch",
      quantity: 2,
      status: "declined",
      failureReason: "Fondos insuficientes",
      occurredAt: "2026-06-02T00:00:00.000Z",
    });
    expect((await get(b, "/plan")).body.lastCharge).toBeNull();
  });

  it("pedir una compra no borra el enlace de la suscripción vencida", async () => {
    const shop = await workshop({ plan: "basico", status: "past_due" });
    await handler.handle(
      result("charge.payment_required", charge(shop, "basico-month", { chargeType: "subscription" })),
    );
    await post(shop, "/extras/checkout", { kind: "user", quantity: 1 }).expect(202);
    expect((await accountOf(shop.id)).checkoutUrl).toBe("https://pago.example.com/basico-month");
  });

  it("pedir una compra sí borra el enlace de otra compra del mismo tipo", async () => {
    const shop = await workshop();
    await handler.handle(result("charge.payment_required", charge(shop, "extra-user")));
    await post(shop, "/extras/checkout", { kind: "user", quantity: 1 }).expect(202);
    expect((await accountOf(shop.id)).checkoutUrl).toBeNull();
  });
});
