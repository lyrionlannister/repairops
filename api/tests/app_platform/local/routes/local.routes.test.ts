import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Local } from "../../../../src/app_platform/local/entities/local.entity.js";
import { LocalDao } from "../../../../src/app_platform/local/daos/local.dao.js";
import { LocalService } from "../../../../src/app_platform/local/services/local.service.js";
import { LocalController } from "../../../../src/app_platform/local/controllers/local.controller.js";
import { createLocalRouter } from "../../../../src/app_platform/local/routes/local.routes.js";
import { setupStaff } from "../../../support/staff.js";

// OWASP B7: GET /local recortado por rol. Sin local.manage no salen los
// folios siguientes ni el tope de diferencia de caja sin autorizar.
describe("GET /local por rol (OWASP B7)", () => {
  let app: express.Express;
  const tenantId = `${Date.now()}97`;
  let tokens: Record<string, string> = {};

  beforeAll(async () => {
    await AppDataSource.initialize();
    ({ tokens } = await setupStaff(AppDataSource, tenantId, ["owner", "technician"]));
    const controller = new LocalController(
      new LocalService(new LocalDao(AppDataSource.getRepository(Local))),
    );
    app = express();
    app.use(express.json());
    app.use("/local", createLocalRouter(controller));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("el técnico ve identidad/moneda/zona, pero no folios ni tope de caja", async () => {
    const res = await request(app)
      .get("/local")
      .set("Authorization", `Bearer ${tokens["technician"]}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("currency");
    expect(res.body).toHaveProperty("timeZone");
    expect(res.body).toHaveProperty("brandPalette");
    for (const field of [
      "nextControlNumber",
      "nextSaleNumber",
      "nextReturnNumber",
      "nextQuoteNumber",
      "nextCutNumber",
      "nextCountNumber",
      "maxUnauthorizedCashVariance",
      "tenantId",
    ]) {
      expect(res.body, field).not.toHaveProperty(field);
    }
  });

  it("el owner (local.manage) ve la configuración completa", async () => {
    const res = await request(app).get("/local").set("Authorization", `Bearer ${tokens["owner"]}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("nextControlNumber");
    expect(res.body).toHaveProperty("maxUnauthorizedCashVariance");
    expect(res.body).toHaveProperty("currency");
  });
});
