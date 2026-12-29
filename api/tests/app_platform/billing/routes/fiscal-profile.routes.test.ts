import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { AuditLog } from "../../../../src/core/audit/entities/audit-log.entity.js";
import { AuditLogDao } from "../../../../src/core/audit/daos/audit-log.dao.js";
import { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import { BillingAccount } from "../../../../src/app_platform/billing/entities/billing-account.entity.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { TenantFiscalProfile } from "../../../../src/app_platform/billing/entities/tenant-fiscal-profile.entity.js";
import { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { TenantFiscalProfileDao } from "../../../../src/app_platform/billing/daos/tenant-fiscal-profile.dao.js";
import { FiscalProfileService } from "../../../../src/app_platform/billing/services/fiscal-profile.service.js";
import { NoopFiscalProfileSavedHook } from "../../../../src/app_platform/billing/services/fiscal-profile-saved.hook.js";
import { FiscalProfileController } from "../../../../src/app_platform/billing/controllers/fiscal-profile.controller.js";
import { BillingController } from "../../../../src/app_platform/billing/controllers/billing.controller.js";
import { createBillingRouter } from "../../../../src/app_platform/billing/routes/billing.routes.js";
import { setupStaff } from "../../../support/staff.js";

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

const body = {
  personType: "natural",
  identification: "GODE561231GR8",
  legalName: "Taller de ejemplo",
  taxRegime: "612",
  postalCode: "06700",
  email: "facturas@example.com",
};

describe("rutas del perfil fiscal", () => {
  let app: express.Express;
  const tenantA = `${Date.now()}71`;
  const tenantB = `${Date.now()}72`;
  let a: Record<string, string> = {};
  let b: Record<string, string> = {};

  beforeAll(async () => {
    await AppDataSource.initialize();
    ({ tokens: a } = await setupStaff(AppDataSource, tenantA, ["owner", "cashier"]));
    ({ tokens: b } = await setupStaff(AppDataSource, tenantB, ["owner"]));
    for (const id of [tenantA, tenantB]) {
      await AppDataSource.query(
        `INSERT INTO subscriptions (tenant_id, plan_id) SELECT $1, id FROM plans WHERE key = 'basico'`,
        [id],
      );
    }
    const service = new FiscalProfileService(
      new TenantFiscalProfileDao(AppDataSource.getRepository(TenantFiscalProfile)),
      new BillingAccountDao(AppDataSource.getRepository(BillingAccount)),
      new BillingOutboxDao(AppDataSource.getRepository(BillingOutbox)),
      AppDataSource.getRepository(Tenant),
      new AuditLogService(new AuditLogDao(AppDataSource.getRepository(AuditLog))),
      new NoopFiscalProfileSavedHook(),
    );
    app = express();
    app.use(express.json());
    app.use(
      "/billing",
      createBillingRouter(
        new BillingController({} as never, {} as never, {} as never, {} as never),
        new FiscalProfileController(service),
        { prepare: () => undefined, register: () => undefined, get: () => undefined, refresh: () => undefined } as never,
      ),
    );
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  const get = (token: string) =>
    request(app).get("/billing/fiscal-profile").set("Authorization", `Bearer ${token}`);
  const put = (token: string, data: object) =>
    request(app).put("/billing/fiscal-profile").set("Authorization", `Bearer ${token}`).send(data);

  it("sin perfil responde 404", async () => {
    expect((await get(a["owner"])).status).toBe(404);
  });

  it("sin billing.read ni billing.manage responde 403", async () => {
    expect((await get(a["cashier"])).status).toBe(403);
    expect((await put(a["cashier"], body)).status).toBe(403);
  });

  it("valida según el país del taller, no según el cuerpo", async () => {
    const res = await put(a["owner"], { ...body, taxRegime: "1", country: "CO" });
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual([expect.stringContaining("Régimen fiscal")]);
  });

  it("guarda y devuelve el perfil sin ids internos ni campos de más", async () => {
    const saved = await put(a["owner"], { ...body, country: "CO", tenantId: tenantB, id: "1" });
    expect(saved.status).toBe(200);
    const read = await get(a["owner"]);
    expect(read.status).toBe(200);
    expect(read.body).toEqual({
      ...body,
      country: "MX",
      identificationType: null,
      municipalityCode: null,
    });
    expect(saved.body).toEqual(read.body);
  });

  it("otro taller no ve ese perfil", async () => {
    expect((await get(b["owner"])).status).toBe(404);
  });
});
