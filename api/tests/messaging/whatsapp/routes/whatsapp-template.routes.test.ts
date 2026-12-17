import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import type { UserRole } from "../../../../src/identity/auth/entities/user.entity.js";
import { createWhatsappTenantTemplateRouter } from "../../../../src/messaging/whatsapp/routes/whatsapp-tenant-template.routes.js";
import { createWhatsappTemplateUsageRouter } from "../../../../src/messaging/whatsapp/routes/whatsapp-template-usage.routes.js";
import { createWhatsappPlatformTemplateRouter } from "../../../../src/messaging/whatsapp/routes/whatsapp-platform-template.routes.js";
import type { WhatsappTenantTemplateController } from "../../../../src/messaging/whatsapp/controllers/whatsapp-tenant-template.controller.js";
import type { WhatsappTemplateUsageController } from "../../../../src/messaging/whatsapp/controllers/whatsapp-template-usage.controller.js";
import type { WhatsappPlatformTemplateController } from "../../../../src/messaging/whatsapp/controllers/whatsapp-platform-template.controller.js";
import { setupStaff } from "../../../support/staff.js";

// Controladores reemplazados por stubs: aquí solo se prueba el permiso de cada ruta.
describe("rutas de plantillas de WhatsApp: permisos", () => {
  let app: express.Express;
  const tenantId = `${Date.now()}83`;
  let tokens: Record<string, string> = {};
  const ok = vi.fn((_req: express.Request, res: express.Response) => {
    res.status(200).json({});
  });
  const stub = new Proxy({}, { get: () => ok });

  beforeAll(async () => {
    await AppDataSource.initialize();
    ({ tokens } = await setupStaff(AppDataSource, tenantId, ["owner", "cashier", "employee", "technician"]));
    app = express();
    app.use(express.json());
    app.use("/whatsapp/templates", createWhatsappTenantTemplateRouter(stub as WhatsappTenantTemplateController));
    app.use("/whatsapp/template-usages", createWhatsappTemplateUsageRouter(stub as WhatsappTemplateUsageController));
    app.use("/platform/whatsapp-templates", createWhatsappPlatformTemplateRouter(stub as WhatsappPlatformTemplateController));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  const as = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });

  it.each<UserRole>(["cashier", "employee", "technician"])("GET /whatsapp/templates rechaza a %s (403)", async (role) => {
    expect((await request(app).get("/whatsapp/templates").set(as(role))).status).toBe(403);
    expect((await request(app).get("/whatsapp/template-usages").set(as(role))).status).toBe(403);
  });

  it("el dueño del taller administra sus plantillas y usos", async () => {
    expect((await request(app).get("/whatsapp/templates").set(as("owner"))).status).toBe(200);
    expect((await request(app).post("/whatsapp/templates/import").set(as("owner")).send({})).status).toBe(200);
    expect((await request(app).put("/whatsapp/template-usages/evento").set(as("owner")).send({})).status).toBe(200);
  });

  it("las plantillas de plataforma exigen permiso de plataforma, aunque seas dueño del taller", async () => {
    expect((await request(app).get("/platform/whatsapp-templates").set(as("owner"))).status).toBe(403);
    expect((await request(app).post("/platform/whatsapp-templates").set(as("owner")).send({})).status).toBe(403);
  });
});
