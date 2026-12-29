import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { CatalogApplication } from "../../../../src/app_platform/billing/entities/catalog-application.entity.js";
import { CatalogItem } from "../../../../src/app_platform/billing/entities/catalog-item.entity.js";
import { Plan } from "../../../../src/app_platform/billing/entities/plan.entity.js";
import { CatalogApplicationDao } from "../../../../src/app_platform/billing/daos/catalog-application.dao.js";
import { CatalogDao } from "../../../../src/app_platform/billing/daos/catalog.dao.js";
import { PlanDao } from "../../../../src/app_platform/billing/daos/plan.dao.js";
import { CatalogSyncService } from "../../../../src/app_platform/billing/catalog/catalog-sync.service.js";
import type { CatalogSnapshotClient } from "../../../../src/app_platform/billing/catalog/catalog-snapshot.client.js";
import type { BillingMessaging } from "../../../../src/app_platform/billing/messaging/billing-messaging.js";
import type { InboundHandler } from "../../../../src/app_platform/billing/messaging/messaging.types.js";
import { BillingUnavailableError } from "../../../../src/app_platform/billing/errors/billing-unavailable.error.js";
import { HealthController } from "../../../../src/app_platform/monitoring/controllers/health.controller.js";
import { sendError } from "../../../../src/core/http/error-response.js";

const application = (version: number, extra: Record<string, unknown> = {}) => ({
  name: "repairops",
  version,
  active: true,
  issuerByCountry: { CO: "issuer-a" },
  ...extra,
});

const price = (validFrom: string, amount: string) => ({
  id: "7e2f4a52-1d8b-4a6e-b1f0-8a5c1d4e9f01",
  country: "CO",
  currency: "COP",
  amount,
  minAmount: null,
  maxAmount: null,
  taxCode: "01",
  taxRate: "19.00",
  unitMeasureCode: "94",
  validFrom,
});

const item = (itemCode: string, version: number, extra: Record<string, unknown> = {}) => ({
  application: "repairops",
  itemCode,
  name: "Artículo",
  kind: "plan",
  active: true,
  period: "month",
  trialDays: 14,
  limits: {},
  prices: [],
  version,
  ...extra,
});

describe("CatalogSyncService", () => {
  const codes = ["basico-month", "basico-year", "product-a-month", "product-b-month", "extra-user"];
  const fetchSnapshot = vi.fn();
  const consume = vi.fn<(queue: string, handler: InboundHandler) => void>();
  let catalog: CatalogDao;
  let service: CatalogSyncService;
  let originalPlan: Plan;

  const items = () => AppDataSource.getRepository(CatalogItem);
  const applications = () => AppDataSource.getRepository(CatalogApplication);
  const plans = () => AppDataSource.getRepository(Plan);
  const clean = async () => {
    await applications().clear();
    for (const itemCode of codes) await items().delete({ itemCode });
  };

  beforeAll(async () => {
    await AppDataSource.initialize();
    for (const name of [
      "PAYMENTS_API_URL",
      "PAYMENTS_API_KEY",
      "PAYMENTS_RABBITMQ_URL",
      "INVOICING_RABBITMQ_URL",
      "CATALOG_API_URL",
      "CATALOG_API_KEY",
      "CATALOG_RABBITMQ_URL",
    ]) {
      vi.stubEnv(name, "x");
    }
    originalPlan = await plans().findOneByOrFail({ key: "basico" });
    const applicationDao = new CatalogApplicationDao(applications());
    catalog = new CatalogDao(items(), applicationDao);
    service = new CatalogSyncService(
      catalog,
      applicationDao,
      new PlanDao(plans()),
      { fetch: fetchSnapshot },
      { catalog: { consume } } as unknown as BillingMessaging,
    );
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await clean();
  });

  afterAll(async () => {
    await service.stop();
    vi.unstubAllEnvs();
    await clean();
    await plans().save(originalPlan);
    await AppDataSource.destroy();
  });

  it("una versión menor o igual no pisa", async () => {
    expect(await service.apply("item", item("product-a-month", 2, { name: "v2" }))).toBe(true);
    expect(await service.apply("item", item("product-a-month", 2, { name: "igual" }))).toBe(false);
    expect(await service.apply("item", item("product-a-month", 1, { name: "v1" }))).toBe(false);
    expect((await catalog.findItem("product-a-month"))?.name).toBe("v2");

    await service.apply("application", application(3));
    await service.apply("application", application(2, { active: false }));
    expect(await catalog.application()).toMatchObject({
      version: 3,
      active: true,
      countriesWithoutInvoicing: [],
    });
  });

  it("un precio futuro no es el vigente", async () => {
    const prices = [
      price("2026-01-01T00:00:00.000Z", "10.00"),
      price("2026-06-01T00:00:00.000Z", "20.00"),
      price("2030-01-01T00:00:00.000Z", "30.00"),
    ];
    await service.apply("item", item("product-a-month", 1, { prices }));
    const at = new Date("2027-01-01T00:00:00.000Z");
    expect((await catalog.currentPrice("product-a-month", "CO", at))?.amount).toBe("20.00");
    expect(await catalog.currentPrice("product-a-month", "MX", at)).toBeNull();
    expect(await catalog.currentPrice("product-a-month", "CO", new Date("2025-01-01"))).toBeNull();
    expect(await catalog.currentPrice("product-b", "CO", at)).toBeNull();
  });

  it("listPlans devuelve solo planes activos", async () => {
    await service.apply("item", item("product-a-month", 1));
    await service.apply("item", item("product-b-month", 1, { active: false }));
    await service.apply("item", item("extra-user", 1, { kind: "top_up", period: null }));
    const listed = (await catalog.listPlans()).map((plan) => plan.itemCode);
    expect(listed).toContain("product-a-month");
    expect(listed).not.toContain("product-b-month");
    expect(listed).not.toContain("extra-user");
  });

  it("item.updated de basico-month actualiza max_users del plan basico", async () => {
    const platform = await plans().findOneByOrFail({ key: "platform" });
    service.start();
    const [queue, handler] = consume.mock.calls[0];
    expect(queue).toBe("catalog.events.repairops");

    await handler({
      version: 1,
      messageId: "1",
      type: "item.updated",
      occurredAt: "",
      data: item("basico-month", 1, { limits: { maxUsers: 7, whatsappMonthlyQuota: 900 } }),
    });
    expect(await plans().findOneByOrFail({ key: "basico" })).toMatchObject({
      maxUsers: 7,
      maxBranches: null,
      maxRoles: null,
      whatsappMonthlyQuota: 900,
    });

    await service.apply("item", item("basico-month", 1, { limits: { maxUsers: 99 } }));
    expect((await plans().findOneByOrFail({ key: "basico" })).maxUsers).toBe(7);
    await service.apply("item", item("product-a-month", 1, { limits: { maxUsers: 99 } }));
    expect(await plans().findOneByOrFail({ key: "platform" })).toEqual(platform);
    await service.stop();
  });

  const plan = (period: "month" | "year", version: number, maxUsers?: number, active = true) =>
    item(`basico-${period}`, version, {
      period,
      active,
      limits: maxUsers === undefined ? {} : { maxUsers },
    });
  const basicoMaxUsers = async () => (await plans().findOneByOrFail({ key: "basico" })).maxUsers;

  it("desactivar basico-year no cambia los límites mientras basico-month siga activo", async () => {
    await service.apply("item", plan("month", 1, 5));
    await service.apply("item", plan("year", 1, 9));
    await service.apply("item", plan("year", 2, undefined, false));
    expect(await basicoMaxUsers()).toBe(5);
  });

  it.each([
    ["month", "year"],
    ["year", "month"],
  ] as const)("con los dos activos mandan los de -month (llega %s y luego %s)", async (a, b) => {
    const limits = { month: 5, year: 9 };
    await service.apply("item", plan(a, 1, limits[a]));
    await service.apply("item", plan(b, 1, limits[b]));
    expect(await basicoMaxUsers()).toBe(5);
  });

  it("con los dos a la vez mandan los de -month", async () => {
    for (let version = 1; version <= 10; version += 1) {
      await Promise.all([
        service.apply("item", plan("year", version, 100 + version)),
        service.apply("item", plan("month", version, version)),
      ]);
      expect(await basicoMaxUsers()).toBe(version);
    }
  });

  it("desactivar basico-month deja los de basico-year; sin ninguno activo la fila no cambia", async () => {
    await service.apply("item", plan("month", 1, 5));
    await service.apply("item", plan("year", 1, 9));
    await service.apply("item", plan("month", 2, 5, false));
    expect(await basicoMaxUsers()).toBe(9);

    const before = await plans().findOneByOrFail({ key: "basico" });
    await service.apply("item", plan("year", 2, 3, false));
    expect(await plans().findOneByOrFail({ key: "basico" })).toEqual(before);
  });

  it("si falla la fila del plan no queda guardado el artículo", async () => {
    const plansDao = new PlanDao(plans());
    vi.spyOn(plansDao, "updateLimits").mockRejectedValue(new Error("base caída"));
    const applicationDao = new CatalogApplicationDao(applications());
    const failing = new CatalogSyncService(
      catalog,
      applicationDao,
      plansDao,
      {} as CatalogSnapshotClient,
      {} as BillingMessaging,
    );
    await expect(failing.apply("item", item("basico-month", 1))).rejects.toThrow("base caída");
    expect(await catalog.findItem("basico-month")).toBeNull();
  });

  it("un evento inválido o de un tipo desconocido se confirma sin guardar nada", async () => {
    service.start();
    const handler = consume.mock.calls[0][1];
    const event = { messageId: "1", occurredAt: "" };
    await expect(
      handler({ ...event, type: "item.updated", data: item("product-a-month", 0) }),
    ).resolves.toBeUndefined();
    await expect(handler({ ...event, type: "otro.evento", data: {} })).resolves.toBeUndefined();
    expect(await catalog.findItem("product-a-month")).toBeNull();
    await service.stop();
  });

  it("un elemento inválido de la foto se salta", async () => {
    fetchSnapshot.mockResolvedValue({
      applications: [application(1)],
      items: [
        null,
        item("product-a-month", 1, { limits: { maxUsers: 0 } }),
        item("product-b-month", 1, { prices: [price("2026-01-01T00:00:00.000Z", "1.234")] }),
        item("extra-user", 1, { kind: "top_up", period: null }),
      ],
    });
    await service.syncSnapshot();
    expect(await catalog.application()).toMatchObject({ version: 1 });
    expect(await catalog.findItem("product-a-month")).toBeNull();
    expect(await catalog.findItem("product-b-month")).toBeNull();
    expect(await catalog.findItem("extra-user")).not.toBeNull();
  });

  it("sin foto y con la copia vacía, requireReady lanza BILLING_UNAVAILABLE y la API sigue respondiendo /health", async () => {
    fetchSnapshot.mockRejectedValue(new TypeError("fetch failed"));
    service.start();
    await vi.waitFor(() => expect(fetchSnapshot).toHaveBeenCalled());

    const app = express();
    app.get(
      "/health",
      new HealthController({ check: async () => ({ status: "healthy", checks: {} }) }).check,
    );
    app.get("/charge", async (_req, res) => {
      try {
        await service.requireReady();
        res.json({});
      } catch (error) {
        sendError(res, error, 500);
      }
    });
    await expect(service.requireReady()).rejects.toBeInstanceOf(BillingUnavailableError);
    const charge = await request(app).get("/charge");
    expect(charge.status).toBe(503);
    expect(charge.body.code).toBe("BILLING_UNAVAILABLE");
    expect((await request(app).get("/health")).status).toBe(200);

    await service.apply("application", application(1));
    await expect(service.requireReady()).resolves.toBeUndefined();
    await service.stop();
  });
});
