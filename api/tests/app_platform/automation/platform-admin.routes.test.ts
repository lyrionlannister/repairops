import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../src/core/config/data-source.js";
import { createAutomationAdminRouter } from "../../../src/app_platform/automation/routes/automation-admin.routes.js";
import { AutomationAdminController } from "../../../src/app_platform/automation/controllers/automation-admin.controller.js";
import { createN8nIntegrationRouter } from "../../../src/app_platform/integrations/routes/n8n-integration.routes.js";
import { N8nIntegrationController } from "../../../src/app_platform/integrations/controllers/n8n-integration.controller.js";
import { N8nTenantTokenController } from "../../../src/messaging/n8n/controllers/n8n-tenant-token.controller.js";
import { N8nTenantTokenService } from "../../../src/messaging/n8n/services/n8n-tenant-token.service.js";
import type { TenantN8nTokenDao } from "../../../src/messaging/n8n/daos/tenant-n8n-token.dao.js";
import type { Repository } from "typeorm";
import type { Tenant } from "../../../src/core/tenancy/entities/tenant.entity.js";
import type { AuditLogService } from "../../../src/core/audit/services/audit-log.service.js";
import { setupStaff } from "../../support/staff.js";

describe("automation y n8n: solo admin de plataforma", () => {
  let app: express.Express;
  const tenantId = `${Date.now()}81`;
  const adminTenantId = `${Date.now()}82`;
  let tokens: Record<string, string> = {};
  let adminToken = "";

  beforeAll(async () => {
    await AppDataSource.initialize();
    ({ tokens } = await setupStaff(AppDataSource, tenantId, ["owner", "cashier"]));
    const admin = await setupStaff(AppDataSource, adminTenantId, ["owner"]);
    await AppDataSource.query(`UPDATE usuarios SET es_platform_admin = true WHERE id = $1`, [
      admin.userIds["owner"],
    ]);
    adminToken = admin.tokens["owner"];

    app = express();
    app.use(express.json());
    app.use("/automation", createAutomationAdminRouter(new AutomationAdminController()));
    const tokenService = new N8nTenantTokenService(
      {
        findActiveWorkflowToken: vi.fn().mockResolvedValue(null),
        create: vi.fn(async (data: object) => ({ id: "1", publicId: "p-1", ...data })),
        revokeActiveForTenantExcept: vi.fn().mockResolvedValue(undefined),
      } as unknown as TenantN8nTokenDao,
      { findOneBy: vi.fn().mockResolvedValue(null) } as unknown as Repository<Tenant>,
      { record: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogService,
    );
    app.use(
      "/integrations/n8n",
      createN8nIntegrationRouter(
        new N8nIntegrationController(),
        new N8nTenantTokenController(tokenService),
      ),
    );
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  const paths = ["/automation/config", "/integrations/n8n"];

  it.each(paths)("%s rechaza al dueño y al cajero de un taller (403)", async (path) => {
    for (const role of ["owner", "cashier"]) {
      const read = await request(app).get(path).set("Authorization", `Bearer ${tokens[role]}`);
      expect(read.status).toBe(403);
      const write = await request(app)
        .patch(path)
        .set("Authorization", `Bearer ${tokens[role]}`)
        .send({});
      expect(write.status).toBe(403);
    }
  });

  it.each(paths)("%s deja pasar al admin de plataforma", async (path) => {
    const res = await request(app).get(path).set("Authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  // OWASP M1: el token interno es del taller; su owner lo consulta y rota,
  // el cajero (sin local.manage) no.
  it("el owner consulta y rota el token n8n de su taller; el cajero no", async () => {
    const status = await request(app)
      .get("/integrations/n8n/tenant-token")
      .set("Authorization", `Bearer ${tokens["owner"]}`);
    expect(status.status).toBe(200);
    expect(status.body).toMatchObject({ hasActiveToken: false });

    const rotated = await request(app)
      .post("/integrations/n8n/tenant-token/rotate")
      .set("Authorization", `Bearer ${tokens["owner"]}`);
    expect(rotated.status).toBe(201);
    expect(rotated.body.token).toMatch(/^ro_n8n_[0-9a-f]{64}$/);

    const cashierStatus = await request(app)
      .get("/integrations/n8n/tenant-token")
      .set("Authorization", `Bearer ${tokens["cashier"]}`);
    expect(cashierStatus.status).toBe(403);
    const cashierRotate = await request(app)
      .post("/integrations/n8n/tenant-token/rotate")
      .set("Authorization", `Bearer ${tokens["cashier"]}`);
    expect(cashierRotate.status).toBe(403);
  });
});
