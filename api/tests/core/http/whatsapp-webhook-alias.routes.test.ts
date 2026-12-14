import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { container } from "tsyringe";
import { registerRoutes } from "../../../src/core/http/register-routes.js";
import { WhatsappWebhookController } from "../../../src/messaging/whatsapp/controllers/whatsapp-webhook.controller.js";
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

const verifyQuery = {
  "hub.mode": "subscribe",
  "hub.verify_token": "alias-verify-token",
  "hub.challenge": "challenge-123",
};

describe("webhook de WhatsApp: ruta nueva y alias heredado", () => {
  let app: express.Express;
  const previousToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  beforeAll(() => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = verifyQuery["hub.verify_token"];
    const webhookController = new WhatsappWebhookController({
      enqueuePayload: vi.fn().mockResolvedValue(undefined),
    } as never);
    const stub = new Proxy({}, { get: () => () => undefined });
    vi.spyOn(container, "resolve").mockImplementation((token) =>
      token === WhatsappWebhookController ? webhookController : stub,
    );
    app = express();
    registerRoutes(app);
  });

  afterAll(() => {
    vi.restoreAllMocks();
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = previousToken;
  });

  it.each(["/api/v1/whatsapp/webhook", "/api/v1/whatsapp-official/webhook"])(
    "%s responde el handshake de Meta",
    async (path) => {
      const res = await request(app).get(path).query(verifyQuery);
      expect(res.status).toBe(200);
      expect(res.text).toBe(verifyQuery["hub.challenge"]);
    },
  );

  it("el alias solo expone el webhook, no el resto del módulo", async () => {
    const res = await request(app).get("/api/v1/whatsapp-official/status");
    expect(res.status).toBe(404);
  });
});
