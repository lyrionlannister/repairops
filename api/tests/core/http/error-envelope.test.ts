import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BusinessError } from "../../../src/core/http/business-error.js";
import { errorEnvelope } from "../../../src/core/http/error-envelope.js";
import { sendError } from "../../../src/core/http/error-response.js";
import { requestContextMiddleware } from "../../../src/core/http/request-context.js";

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(requestContextMiddleware, errorEnvelope);
  app.get("/no-existe", (_req, res) => void res.status(404).json({ error: "Nota no encontrada" }));
  app.get("/con-codigo", (_req, res) => void res.status(403).json({ error: "x", code: "email_unverified" }));
  app.get("/negocio", (_req, res) => sendError(res, new BusinessError("Caja cerrada", 409, "cash_closed"), 400));
  app.get("/ok", (_req, res) => void res.status(200).json({ error: null }));
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

const get = async (path: string) => {
  const response = await fetch(base + path, { headers: { "X-Request-Id": "elegido-por-el-cliente" } });
  return {
    status: response.status,
    header: response.headers.get("x-request-id"),
    body: (await response.json()) as Record<string, unknown>,
  };
};

describe("errorEnvelope", () => {
  it("agrega código por estado y el mismo requestId del header", async () => {
    const { status, header, body } = await get("/no-existe");
    expect(status).toBe(404);
    expect(body).toEqual({ error: "Nota no encontrada", code: "not_found", requestId: header });
    expect(header).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("respeta el código propio de la respuesta y del error de negocio", async () => {
    expect((await get("/con-codigo")).body["code"]).toBe("email_unverified");
    const business = await get("/negocio");
    expect(business.status).toBe(409);
    expect(business.body).toMatchObject({ error: "Caja cerrada", code: "cash_closed" });
  });

  it("no toca las respuestas correctas", async () => {
    expect((await get("/ok")).body).toEqual({ error: null });
  });
});
