import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { WhatsappWebhookController } from "../../../../src/messaging/whatsapp/controllers/whatsapp-webhook.controller.js";
import type { WhatsappInboundQueueService } from "../../../../src/messaging/whatsapp/services/whatsapp-inbound-queue.service.js";
import type { WhatsappWebhookAuthService } from "../../../../src/messaging/whatsapp/services/whatsapp-webhook-auth.service.js";

function makeRes() {
  const res = { status: vi.fn(), send: vi.fn(), sendStatus: vi.fn() } as unknown as Response;
  vi.mocked(res.status).mockReturnValue(res);
  return res;
}

function makeQueue(enqueuePayload = vi.fn().mockResolvedValue(undefined)) {
  return { enqueuePayload } as unknown as WhatsappInboundQueueService;
}

function makeAuth({ signature = true, verifyToken = true } = {}) {
  return {
    isValidSignature: vi.fn().mockResolvedValue(signature),
    isValidVerifyToken: vi.fn().mockResolvedValue(verifyToken),
  } as unknown as WhatsappWebhookAuthService;
}

function signedRequest(body: unknown): Request {
  return {
    body,
    rawBody: Buffer.from(JSON.stringify(body)),
    header: vi.fn().mockReturnValue("sha256=abc"),
  } as unknown as Request;
}

describe("WhatsappWebhookController.receive", () => {
  it("con firma válida encola el payload y responde 200", async () => {
    const queue = makeQueue();
    const auth = makeAuth();
    const controller = new WhatsappWebhookController(queue, auth);
    const body = { entry: [{ id: "waba-1" }] };
    const req = signedRequest(body);
    const res = makeRes();

    await controller.receive(req, res);

    expect(auth.isValidSignature).toHaveBeenCalledWith(req.rawBody, "sha256=abc");
    expect(queue.enqueuePayload).toHaveBeenCalledWith(body);
    expect(res.sendStatus).toHaveBeenCalledWith(200);
  });

  it("con firma inválida responde 401 sin encolar", async () => {
    const queue = makeQueue();
    const controller = new WhatsappWebhookController(queue, makeAuth({ signature: false }));
    const res = makeRes();

    await controller.receive(signedRequest({ entry: [] }), res);

    expect(queue.enqueuePayload).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(401);
  });

  it("sin body crudo responde 401 sin consultar firmas", async () => {
    const auth = makeAuth();
    const controller = new WhatsappWebhookController(makeQueue(), auth);
    const res = makeRes();

    await controller.receive({ body: {}, header: vi.fn() } as unknown as Request, res);

    expect(auth.isValidSignature).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(401);
  });

  it("si no se pudo encolar responde 500 para que Meta reintente", async () => {
    const queue = makeQueue(vi.fn().mockRejectedValue(new Error("redis caido")));
    const controller = new WhatsappWebhookController(queue, makeAuth());
    const res = makeRes();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await controller.receive(signedRequest({}), res);

    expect(res.sendStatus).toHaveBeenCalledTimes(1);
    expect(res.sendStatus).toHaveBeenCalledWith(500);
    errorSpy.mockRestore();
  });
});

describe("WhatsappWebhookController.verify", () => {
  const query = (token: unknown) =>
    ({
      query: { "hub.mode": "subscribe", "hub.verify_token": token, "hub.challenge": "123" },
    }) as unknown as Request;

  it("devuelve el challenge cuando el token pertenece a una cuenta", async () => {
    const auth = makeAuth();
    const controller = new WhatsappWebhookController(makeQueue(), auth);
    const res = makeRes();

    await controller.verify(query("token-de-cuenta"), res);

    expect(auth.isValidVerifyToken).toHaveBeenCalledWith("token-de-cuenta");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith("123");
  });

  it("rechaza un token desconocido con 403", async () => {
    const controller = new WhatsappWebhookController(makeQueue(), makeAuth({ verifyToken: false }));
    const res = makeRes();

    await controller.verify(query("incorrecto"), res);

    expect(res.sendStatus).toHaveBeenCalledWith(403);
  });

  it("rechaza un token enviado como arreglo con 403", async () => {
    const auth = makeAuth();
    const controller = new WhatsappWebhookController(makeQueue(), auth);
    const res = makeRes();

    await controller.verify(query(["token-de-cuenta"]), res);

    expect(auth.isValidVerifyToken).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(403);
  });
});
