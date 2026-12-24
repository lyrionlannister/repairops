import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { publicIdResponses } from "../../../../src/core/http/public-id/public-id-response.js";
import { WompiBillingController } from "../../../../src/app_platform/billing/controllers/wompi-billing.controller.js";
import { createWompiBillingRouter } from "../../../../src/app_platform/billing/routes/wompi-billing.routes.js";
import { wompiServices } from "../../../support/billing-gateways.js";
import { setupStaff } from "../../../support/staff.js";
import { setWompiTestEnv, wompiClientNetworkMock } from "../../../support/wompi-client.mock.js";

vi.mock("../../../../src/app_platform/billing/clients/wompi.client.js", async (importOriginal) =>
  (await import("../../../support/wompi-client.mock.js")).wompiClientModuleMock(importOriginal),
);
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

const UUID = /^[0-9a-f-]{36}$/;

describe("rutas de Wompi", () => {
  let app: express.Express;
  const tenantA = `${Date.now()}71`;
  const tenantB = `${Date.now()}72`;
  let ownerA = "";
  let cashierA = "";
  let ownerB = "";

  const card = {
    type: "CARD",
    token: "tok_test",
    acceptanceToken: "acc",
    acceptPersonalAuth: "auth",
    cardHolder: "Persona Prueba",
    browserInfo: {
      colorDepth: "24",
      screenHeight: "900",
      screenWidth: "1440",
      language: "es-CO",
      userAgent: "test",
      timezone: "300",
    },
    brand: "MASTERCARD",
    lastFour: "0446",
  };

  const post = (path: string, token: string, body: object = {}) =>
    request(app).post(`/wompi${path}`).set("Authorization", `Bearer ${token}`).send(body);
  const get = (path: string, token: string) =>
    request(app).get(`/wompi${path}`).set("Authorization", `Bearer ${token}`);

  beforeAll(async () => {
    setWompiTestEnv();
    await AppDataSource.initialize();
    const a = await setupStaff(AppDataSource, tenantA, ["owner", "cashier"]);
    const b = await setupStaff(AppDataSource, tenantB, ["owner"]);
    ownerA = a.tokens["owner"];
    cashierA = a.tokens["cashier"];
    ownerB = b.tokens["owner"];
    for (const tenantId of [tenantA, tenantB]) {
      await AppDataSource.query(
        `UPDATE tenants SET country = 'CO', billing_provider = 'wompi', currency = 'COP' WHERE id = $1`,
        [tenantId],
      );
      await AppDataSource.query(
        `INSERT INTO subscriptions (tenant_id, plan_id, status, billing_interval, current_period_end)
         SELECT $1, id, 'active', 'month', now() + interval '10 days' FROM plans WHERE key = 'basico'`,
        [tenantId],
      );
    }
    app = express();
    app.use(express.json(), publicIdResponses);
    app.use(
      "/wompi",
      createWompiBillingRouter(new WompiBillingController(wompiServices(AppDataSource).payments)),
    );
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("sin permiso de facturación responde 403 en cada acción", async () => {
    for (const path of [
      "/payment-source",
      "/pending-payment",
      "/renewal/cancel",
      "/renewal/resume",
    ]) {
      expect((await post(path, cashierA)).status).toBe(403);
    }
  });

  it("una tarjeta sin titular o con datos del navegador inválidos responde 400 en español", async () => {
    const res = await post("/payment-source", ownerA, {
      ...card,
      cardHolder: undefined,
      browserInfo: { ...card.browserInfo, screenWidth: 1440.5 },
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain("Titular de la tarjeta");
    expect(JSON.stringify(res.body)).toContain("Ancho de pantalla inválido");

    const missing = await post("/payment-source", ownerA, { ...card, browserInfo: undefined });
    expect(missing.status).toBe(400);
  });

  it("el alta devuelve un id público y otro taller recibe 404", async () => {
    const pending = {
      id: Number(tenantA.slice(-9)),
      status: "PENDING",
      extra: { three_ds_auth: { current_step: "CHALLENGE", three_ds_method_data: "&lt;p&gt;" } },
    };
    wompiClientNetworkMock.createPaymentSource.mockResolvedValue(pending);
    wompiClientNetworkMock.getPaymentSource.mockResolvedValue(pending);

    const created = await post("/payment-source", ownerA, card);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: "pending", challenge: { step: "CHALLENGE" } });
    expect(created.body.id).toMatch(UUID);

    const path = `/payment-source/attempts/${created.body.id}`;
    expect((await get(path, ownerA)).body).toMatchObject({ id: created.body.id, status: "pending" });
    expect((await get(path, ownerB)).status).toBe(404);
    expect((await get(path, cashierA)).status).toBe(403);
  });

  it("cancelar y reanudar responden 204 y repetir reanudar responde 409", async () => {
    expect((await post("/renewal/cancel", ownerA)).status).toBe(204);
    expect((await post("/renewal/resume", ownerA)).status).toBe(204);
    expect((await post("/renewal/resume", ownerA)).status).toBe(409);
    expect((await post("/pending-payment", ownerA)).status).toBe(409);
  });
});
