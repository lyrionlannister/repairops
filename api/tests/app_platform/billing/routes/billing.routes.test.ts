import "reflect-metadata";
import express from "express";
import { randomUUID } from "node:crypto";
import { Decimal } from "decimal.js";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { User } from "../../../../src/identity/auth/entities/user.entity.js";
import { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";
import { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import { BranchService } from "../../../../src/identity/branches/services/branch.service.js";
import { BranchController } from "../../../../src/identity/branches/controllers/branch.controller.js";
import { createBranchRouter } from "../../../../src/identity/branches/routes/branch.routes.js";
import { Plan } from "../../../../src/app_platform/billing/entities/plan.entity.js";
import { Subscription } from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import { BillingAccount } from "../../../../src/app_platform/billing/entities/billing-account.entity.js";
import { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { PlanDao } from "../../../../src/app_platform/billing/daos/plan.dao.js";
import { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import { BillingService } from "../../../../src/app_platform/billing/services/billing.service.js";
import { BillingController } from "../../../../src/app_platform/billing/controllers/billing.controller.js";
import {
  createBillingRouter,
  createPlatformBillingRouter,
} from "../../../../src/app_platform/billing/routes/billing.routes.js";
import { setupStaff } from "../../../support/staff.js";
import { BillingDashboardService } from "../../../../src/app_platform/billing/services/billing-dashboard.service.js";
import { BillingCharge } from "../../../../src/app_platform/billing/entities/billing-charge.entity.js";
import { BillingChargeDao } from "../../../../src/app_platform/billing/daos/billing-charge.dao.js";
import { WhatsappOutboundMessage } from "../../../../src/messaging/whatsapp/entities/whatsapp-outbound-message.entity.js";
import { WhatsappOutboundMessageDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-outbound-message.dao.js";

vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

describe("billing routes", () => {
  let app: express.Express;
  const tenantId = `${Date.now()}61`;
  const adminTenantId = `${Date.now()}62`;
  let tokens: Record<string, string> = {};
  let adminToken = "";
  let tenantPublicId = "";

  beforeAll(async () => {
    await AppDataSource.initialize();
    ({ tokens } = await setupStaff(AppDataSource, tenantId, ["owner", "cashier"]));
    await AppDataSource.query(
      `INSERT INTO subscriptions (tenant_id, plan_id) SELECT $1, id FROM plans WHERE key = 'basico'`,
      [tenantId],
    );
    const admin = await setupStaff(AppDataSource, adminTenantId, ["owner"]);
    await AppDataSource.query(`UPDATE usuarios SET es_platform_admin = true WHERE id = $1`, [
      admin.userIds["owner"],
    ]);
    await AppDataSource.query(
      `INSERT INTO subscriptions (tenant_id, plan_id, status) SELECT $1, id, 'active' FROM plans WHERE key = 'platform'`,
      [adminTenantId],
    );
    adminToken = admin.tokens["owner"];
    [{ publicId: tenantPublicId }] = await AppDataSource.query(
      `SELECT public_id AS "publicId" FROM tenants WHERE id = $1`,
      [tenantId],
    );

    const userDao = new UserDao(AppDataSource.getRepository(User));
    const branchDao = new BranchDao(AppDataSource.getRepository(Branch));
    const subscriptionDao = new SubscriptionDao(AppDataSource.getRepository(Subscription));
    const limits = new PlanLimitService(subscriptionDao, userDao, branchDao);
    const billingController = new BillingController(
      new BillingService(
        new PlanDao(AppDataSource.getRepository(Plan)),
        subscriptionDao,
        limits,
        new BillingAccountDao(AppDataSource.getRepository(BillingAccount)),
      ),
      new BillingDashboardService(
        subscriptionDao,
        new BillingChargeDao(AppDataSource.getRepository(BillingCharge)),
        new WhatsappOutboundMessageDao(AppDataSource.getRepository(WhatsappOutboundMessage)),
      ),
      {} as never,
      {} as never,
      { state: async () => ({}) } as never,
    );

    app = express();
    app.use(express.json());
    app.use("/billing", createBillingRouter(billingController, {
      get: () => undefined,
      save: () => undefined,
    } as never, { prepare: () => undefined, register: () => undefined, get: () => undefined, refresh: () => undefined } as never));
    app.use("/platform", createPlatformBillingRouter(billingController));
    app.use(
      "/branches",
      createBranchRouter(new BranchController(new BranchService(branchDao, limits))),
    );
  });

  afterAll(async () => {
    await AppDataSource.query(`DELETE FROM billing_charges WHERE tenant_id = $1`, [tenantId]);
    await AppDataSource.destroy();
  });

  it("el dueño ve su plan, sus límites y su uso", async () => {
    const res = await request(app)
      .get("/billing/plan")
      .set("Authorization", `Bearer ${tokens["owner"]}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      plan: { key: "basico", maxUsers: 5, maxBranches: 1 },
      status: "trialing",
      limits: { users: 5, branches: 1 },
      usage: { users: 2, branches: 1 },
    });
  });

  it("pendingPlan sale del cambio programado de la cuenta del taller y de ninguna otra", async () => {
    await AppDataSource.query(
      `INSERT INTO billing_accounts (tenant_id, pending_change_plan_code) VALUES ($1, 'cadena-year')`,
      [tenantId],
    );
    const planOf = (token: string) =>
      request(app).get("/billing/plan").set("Authorization", `Bearer ${token}`);

    expect((await planOf(tokens["owner"])).body.pendingPlan).toEqual({
      key: "cadena",
      name: "Cadena",
      billingInterval: "year",
    });
    expect((await planOf(adminToken)).body.pendingPlan).toBeNull();

    await AppDataSource.query(`DELETE FROM billing_accounts WHERE tenant_id = $1`, [tenantId]);
  });

  it("el cajero no ve el plan (403)", async () => {
    const res = await request(app)
      .get("/billing/plan")
      .set("Authorization", `Bearer ${tokens["cashier"]}`);
    expect(res.status).toBe(403);
  });

  it("crear una sucursal por encima del plan responde 402 con código fijo", async () => {
    const res = await request(app)
      .post("/branches")
      .set("Authorization", `Bearer ${tokens["owner"]}`)
      .send({ name: "Segunda sucursal" });
    expect(res.status).toBe(402);
    expect(res.body).toMatchObject({
      code: "plan_limit_reached",
      resource: "branches",
      limit: 1,
      used: 1,
    });
  });

  it("las rutas de plataforma rechazan al dueño de un taller (403)", async () => {
    for (const path of ["/platform/plans", "/platform/tenants"]) {
      const res = await request(app).get(path).set("Authorization", `Bearer ${tokens["owner"]}`);
      expect(res.status).toBe(403);
    }
  });

  it("el admin de plataforma lista planes y talleres", async () => {
    const plans = await request(app)
      .get("/platform/plans")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(plans.status).toBe(200);
    expect(plans.body.map((plan: Plan) => [plan.key, plan.maxUsers, plan.maxBranches])).toEqual([
      ["basico", 5, 1],
      ["crecimiento", 10, 3],
      ["cadena", 20, 5],
      ["platform", null, null],
    ]);

    const tenants = await request(app)
      .get("/platform/tenants")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(tenants.status).toBe(200);
    expect(tenants.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tenantId: tenantPublicId, usage: { users: 2, branches: 1 } }),
      ]),
    );
  });

  it("PATCH /platform/tenants/:id/subscription responde 404", async () => {
    const res = await request(app)
      .patch(`/platform/tenants/${tenantPublicId}/subscription`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ planKey: "basico" });
    expect(res.status).toBe(404);
  });

  it("el resumen de la plataforma suma billing_charges aprobados", async () => {
    const overview = async () => {
      const res = await request(app)
        .get("/platform/billing/overview?days=7")
        .set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      return res.body;
    };
    const total = (body: { revenueByCurrency: { currency: string; total: string }[] }, currency: string) =>
      new Decimal(body.revenueByCurrency.find((row) => row.currency === currency)?.total ?? 0);
    const planTotal = (body: { revenueByPlan: { planKey: string; billingInterval: string; total: string }[] }) =>
      new Decimal(
        body.revenueByPlan.find((row) => row.planKey === "cadena" && row.billingInterval === "year")
          ?.total ?? 0,
      );
    const before = await overview();
    const charge = (status: string, amount: string, currency: string, type: string, item: string) =>
      AppDataSource.query(
        `INSERT INTO billing_charges
           (tenant_id, charge_id, charge_type, item_code, quantity, status, amount, currency, tax_rate, occurred_at)
         VALUES ($1, $2, $3, $4, 1, $5, $6, $7, 0, $8)`,
        [tenantId, randomUUID(), type, item, status, amount, currency, new Date(Date.now() - 1000)],
      );
    await charge("approved", "100.10", "MXN", "subscription", "cadena-year");
    await charge("approved", "50.20", "MXN", "one_off", "whatsapp-500");
    await charge("approved", "7000.00", "COP", "subscription", "cadena-year");
    await charge("declined", "999.00", "MXN", "subscription", "cadena-year");

    const after = await overview();
    expect(new Decimal(after.revenue).minus(before.revenue).toFixed(2)).toBe("150.30");
    expect(total(after, "MXN").minus(total(before, "MXN")).toFixed(2)).toBe("150.30");
    expect(total(after, "COP").minus(total(before, "COP")).toFixed(2)).toBe("7000.00");
    expect(planTotal(after).minus(planTotal(before)).toFixed(2)).toBe("100.10");
    expect(after.recentPayments).toContainEqual(
      expect.objectContaining({
        planKey: "cadena",
        billingInterval: "year",
        amount: "100.10",
        currency: "MXN",
      }),
    );
    expect(after.recentPayments.map((payment: { amount: string }) => payment.amount)).not.toContain("999.00");
    expect(
      after.recentActivity
        .filter((item: { kind: string }) => item.kind === "payment")
        .every((item: { currency?: string }) => item.currency === "MXN" || item.currency === "COP"),
    ).toBe(true);
  });
});
