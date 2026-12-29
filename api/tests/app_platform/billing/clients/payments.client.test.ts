import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { PaymentsClient } from "../../../../src/app_platform/billing/clients/payments.client.js";
import { PaymentsApiError } from "../../../../src/app_platform/billing/errors/payments-api.error.js";
import { PaymentsUnavailableError } from "../../../../src/app_platform/billing/errors/payments-unavailable.error.js";

const fetchMock = vi.fn<typeof fetch>();
const client = new PaymentsClient();

const CUSTOMER = "0b7f3c1e-1111-4a2b-9c3d-000000000001";
const METHOD = "0b7f3c1e-2222-4a2b-9c3d-000000000002";
const SUBSCRIPTION = "0b7f3c1e-3333-4a2b-9c3d-000000000003";
const BASE = "http://payments.test";
const CARD = { type: "CARD", token: "tok_secreto_123" };
let warn: MockInstance<typeof console.warn>;
let logError: MockInstance<typeof console.error>;

beforeEach(() => {
  for (const name of [
    "PAYMENTS_RABBITMQ_URL",
    "INVOICING_RABBITMQ_URL",
    "CATALOG_API_URL",
    "CATALOG_API_KEY",
    "CATALOG_RABBITMQ_URL",
  ]) {
    vi.stubEnv(name, "x");
  }
  vi.stubEnv("PAYMENTS_API_URL", `${BASE}/`);
  vi.stubEnv("PAYMENTS_API_KEY", "clave-de-prueba");
  vi.stubGlobal("fetch", fetchMock);
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  logError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

function calls(): { url: unknown; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[0];
  return { url, init: init as RequestInit };
}

describe("PaymentsClient: llamadas", () => {
  const cases: [string, () => Promise<unknown>, unknown, string, string, unknown, unknown][] = [
    [
      "preparePaymentMethod",
      () => client.preparePaymentMethod(CUSTOMER),
      { type: "hosted_page", gateway: "gateway-a", environment: "test", data: { url: "https://x" } },
      "POST",
      `/v1/customers/${CUSTOMER}/payment-method/prepare`,
      {},
      { type: "hosted_page", gateway: "gateway-a", environment: "test", data: { url: "https://x" } },
    ],
    [
      "registerPaymentMethod",
      () => client.registerPaymentMethod(CUSTOMER, CARD),
      { id: METHOD },
      "POST",
      `/v1/customers/${CUSTOMER}/payment-method`,
      { data: CARD },
      { id: METHOD },
    ],
    [
      "refreshPaymentMethod",
      () => client.refreshPaymentMethod(CUSTOMER, METHOD),
      { id: METHOD },
      "POST",
      `/v1/customers/${CUSTOMER}/payment-method/${METHOD}/refresh`,
      undefined,
      { id: METHOD },
    ],
    [
      "listPaymentMethods",
      () => client.listPaymentMethods(CUSTOMER),
      { paymentMethods: [{ id: METHOD }] },
      "GET",
      `/v1/customers/${CUSTOMER}/payment-methods`,
      undefined,
      [{ id: METHOD }],
    ],
    [
      "getSubscription",
      () => client.getSubscription(SUBSCRIPTION),
      { id: SUBSCRIPTION, price: "10.00" },
      "GET",
      `/v1/subscriptions/${SUBSCRIPTION}`,
      undefined,
      { id: SUBSCRIPTION, price: "10.00" },
    ],
    [
      "listCharges",
      () => client.listCharges(CUSTOMER, 20, 40),
      { charges: [{ amount: "119000.00" }], limit: 20, offset: 40 },
      "GET",
      `/v1/customers/${CUSTOMER}/charges?limit=20&offset=40`,
      undefined,
      [{ amount: "119000.00" }],
    ],
  ];

  it.each(cases)("%s usa su ruta, método y clave", async (_name, run, reply, method, path, body, result) => {
    fetchMock.mockResolvedValue(Response.json(reply));
    expect(await run()).toEqual(result);
    const { url, init } = calls();
    expect(url).toBe(`${BASE}${path}`);
    expect(init.method).toBe(method);
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers).toMatchObject({ "X-Api-Key": "clave-de-prueba" });
    expect(init.body === undefined ? undefined : JSON.parse(init.body as string)).toEqual(body);
  });

  it("corta la espera a los 10 segundos", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockResolvedValue(Response.json({ paymentMethods: [] }));
    await client.listPaymentMethods(CUSTOMER);
    expect(timeout).toHaveBeenCalledWith(10_000);
  });

  it("rechaza un id que no es UUID sin llamar a pagos", async () => {
    await expect(client.refreshPaymentMethod(CUSTOMER, "..")).rejects.toMatchObject({
      status: 400,
      code: "INVALID_ID",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("PaymentsClient: errores", () => {
  it("un 404 NOT_FOUND pasa a PaymentsApiError", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ code: "NOT_FOUND", message: "No existe", requestId: "r1" }, { status: 404 }),
    );
    const error = await client.getSubscription(SUBSCRIPTION).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PaymentsApiError);
    expect(error).toMatchObject({ status: 404, code: "NOT_FOUND", message: "No existe" });
  });

  it("un 4xx sin cuerpo JSON usa el código UNKNOWN", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 429 }));
    await expect(client.listPaymentMethods(CUSTOMER)).rejects.toMatchObject({
      status: 429,
      code: "UNKNOWN",
    });
  });

  it.each([
    ["un timeout", () => Promise.reject(new DOMException("timeout", "TimeoutError"))],
    ["un fallo de red", () => Promise.reject(new TypeError("fetch failed"))],
    ["un 503", () => Promise.resolve(Response.json({ code: "GATEWAY_NOT_AVAILABLE" }, { status: 503 }))],
    ["un 2xx que no es JSON", () => Promise.resolve(new Response("<html>"))],
    ["un 2xx con una lista en vez de un objeto", () => Promise.resolve(Response.json([]))],
    ["una lista ausente", () => Promise.resolve(Response.json({}))],
  ])("%s lanza PaymentsUnavailableError (503)", async (_name, reply) => {
    fetchMock.mockImplementation(reply);
    const error = await client.listPaymentMethods(CUSTOMER).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PaymentsUnavailableError);
    expect(error).toMatchObject({ status: 503, errorCode: "PAYMENTS_UNAVAILABLE" });
  });

  it("un 2xx con una lista donde va un objeto no se devuelve", async () => {
    fetchMock.mockResolvedValue(Response.json([{ id: SUBSCRIPTION }]));
    await expect(client.getSubscription(SUBSCRIPTION)).rejects.toBeInstanceOf(
      PaymentsUnavailableError,
    );
  });

  it("el registro distingue un timeout de un fallo de red, sin el mensaje", async () => {
    const timeout = new DOMException("detalle interno", "TimeoutError");
    const network = new TypeError("detalle interno", {
      cause: Object.assign(new Error("detalle interno"), { code: "ECONNREFUSED" }),
    });
    for (const failure of [timeout, network]) {
      fetchMock.mockRejectedValueOnce(failure);
      const error = await client.getSubscription(SUBSCRIPTION).catch((e: unknown) => e);
      expect((error as Error).cause).toBe(failure);
    }
    const [first, second] = logError.mock.calls.map(([line]) => String(line));
    expect(first).toContain('"error":"TimeoutError"');
    expect(second).toContain('"error":"TypeError"');
    expect(second).toContain('"causeCode":"ECONNREFUSED"');
    expect(`${first}${second}`).not.toContain("detalle interno");
  });

  it.each([200, 503])("un %i que no es JSON no adjunta el error de lectura como cause", async (status) => {
    fetchMock.mockResolvedValue(new Response("<html>detalle interno", { status }));
    const error = await client.getSubscription(SUBSCRIPTION).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PaymentsUnavailableError);
    expect((error as Error).cause).toBeUndefined();
    expect(String(logError.mock.calls[0]?.[0])).toContain('"error":"SyntaxError"');
  });

  it("registra ruta, estado, código y requestId, sin clave, token ni mensaje", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { code: "PAYMENT_METHOD_DECLINED", message: "detalle tok_secreto_123", requestId: "r9" },
        { status: 422 },
      ),
    );
    await client.registerPaymentMethod(CUSTOMER, CARD).catch(() => {});
    const line = warn.mock.calls.flat().join(" ");
    expect(line).toContain(`/v1/customers/${CUSTOMER}/payment-method`);
    expect(line).toContain("PAYMENT_METHOD_DECLINED");
    expect(line).toContain("r9");
    expect(line).toContain("422");
    expect(line).not.toMatch(/clave-de-prueba|tok_secreto|detalle/);
  });
});
