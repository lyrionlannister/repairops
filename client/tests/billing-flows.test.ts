import { afterEach, describe, expect, it, vi } from "vitest";
import { exportSPKI, generateKeyPair } from "jose";
import { postBilling } from "../src/app_platform/billing/utils/billing-request";
import { pollPlan } from "../src/app_platform/billing/utils/billing-progress";
import {
  preparePaymentMethod,
  registerCard,
} from "../src/app_platform/billing/utils/payment-method";
import type { ApiClient } from "../src/app_platform/billing/types/billing-action";
import { judgeFor } from "../src/app_platform/billing/utils/billing-goal";
import type { PendingCharge, PlanSummary } from "../src/app_platform/billing/types/plan";

afterEach(() => vi.unstubAllGlobals());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => Response.json(body, { status });
const keyOf = (options?: RequestInit) =>
  (options?.headers as Record<string, string>)["Idempotency-Key"]!;
const api = (...replies: Array<Response | Error>) =>
  vi.fn<ApiClient>(async () => {
    const next = replies.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });

describe("POST de cobro", () => {
  it("manda una clave UUID y acepta el 202", async () => {
    const client = api(json({ processing: true }, 202));
    const result = await postBilling(client, "/billing/select-plan", { planKey: "basico" });
    expect(result.kind).toBe("ok");
    expect(keyOf(client.mock.calls[0]![1])).toMatch(UUID);
    expect(client.mock.calls[0]![1]!.body).toBe('{"planKey":"basico"}');
  });

  it("reintenta un fallo de red con la misma clave y cada acción usa una nueva", async () => {
    const client = api(new Error("red"), json({}, 202), json({}, 202));
    await postBilling(client, "/billing/pending-payment");
    await postBilling(client, "/billing/pending-payment");
    const keys = client.mock.calls.map(([, options]) => keyOf(options));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("dos fallos de red terminan en error", async () => {
    const client = api(new Error("red"), new Error("red"));
    expect((await postBilling(client, "/billing/pending-payment")).kind).toBe("error");
    expect(client).toHaveBeenCalledTimes(2);
  });

  it.each([
    [422, "FISCAL_PROFILE_REQUIRED", "fiscal_profile_required"],
    [503, "BILLING_UNAVAILABLE", "unavailable"],
    [409, "PLATFORM_PLAN", "error"],
  ])("traduce %s %s", async (status, code, kind) => {
    const client = api(json({ error: "x", code }, status));
    expect((await postBilling(client, "/billing/extras/checkout")).kind).toBe(kind);
  });
});

const plan = (partial: Partial<PlanSummary>) =>
  ({
    processing: true,
    pendingCharges: [],
    lastCharge: null,
    lastFailure: null,
    ...partial,
  }) as PlanSummary;

describe("estado procesando", () => {
  const wait = vi.fn(async () => {});
  const signal = () => new AbortController().signal;
  const judge = () => judgeFor({ kind: "resume" }, null);

  it("consulta cada 3 s hasta que aparece un cobro por pagar", async () => {
    wait.mockClear();
    const charge = { chargeId: "c", checkoutUrl: "https://pago.test/1" } as PendingCharge;
    const plans = [plan({}), plan({}), plan({ pendingCharges: [charge] })];
    const fetchPlan = vi.fn(async () => plans.shift()!);
    const result = await pollPlan({ fetchPlan, judge: judge(), wait, signal: signal() });
    expect(result).toMatchObject({ status: "checkout", url: "https://pago.test/1" });
    expect(fetchPlan).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledWith(3000, expect.anything());
  });

  it("se rinde a los 2 minutos, también si la consulta falla", async () => {
    const fetchPlan = vi.fn(async () => null);
    const result = await pollPlan({ fetchPlan, judge: judge(), wait, signal: signal() });
    expect(result.status).toBe("timeout");
    expect(fetchPlan).toHaveBeenCalledTimes(40);
  });

  it("para al abortarse", async () => {
    const controller = new AbortController();
    const fetchPlan = vi.fn(async () => {
      controller.abort();
      return plan({});
    });
    const result = await pollPlan({ fetchPlan, judge: judge(), wait, signal: controller.signal });
    expect(result.status).toBe("aborted");
    expect(fetchPlan).toHaveBeenCalledTimes(1);
  });
});

describe("método de pago", () => {
  it("hosted_page abre data.url", async () => {
    const open = vi.fn();
    const client = api(json({ type: "hosted_page", data: { url: "https://pasarela.test/s" } }));
    const result = await preparePaymentMethod(client, open);
    expect(result.kind).toBe("redirected");
    expect(open).toHaveBeenCalledWith("https://pasarela.test/s");
  });

  it("hosted_page no abre enlaces que no sean https", async () => {
    const open = vi.fn();
    const client = api(json({ type: "hosted_page", data: { url: "javascript:alert(1)" } }));
    expect((await preparePaymentMethod(client, open)).kind).toBe("error");
    expect(open).not.toHaveBeenCalled();
  });

  it("browser_tokenization tokeniza con data y envía solo el token", async () => {
    const { publicKey } = await generateKeyPair("RSA-OAEP-256", { extractable: true });
    const data = {
      apiUrl: "https://gateway.test/v1",
      publicKey: "pub_test",
      tokenizationKey: await exportSPKI(publicKey),
      acceptanceToken: "acc",
      acceptanceLink: "https://gateway.test/terms",
      personalDataToken: "per",
      personalDataLink: "https://gateway.test/data",
    };
    const gateway = vi.fn(async () =>
      json({
        data: { id: "tok_1", brand: "VISA", last_four: "4242", exp_month: "02", exp_year: "30" },
      }),
    );
    vi.stubGlobal("fetch", gateway);
    const client = api(
      json({ type: "browser_tokenization", data }),
      json({ id: "m1", status: "available" }, 201),
    );

    const prepared = await preparePaymentMethod(client, vi.fn());
    if (prepared.kind !== "tokenization") throw new Error(prepared.kind);
    const card = {
      number: "4242 4242 4242 4242",
      cvc: "123",
      expMonth: "2",
      expYear: "30",
      cardHolder: " Ana ",
    };
    const browser = {
      colorDepth: "24",
      screenHeight: "1",
      screenWidth: "1",
      language: "es",
      userAgent: "u",
      timezone: "300",
    };
    const result = await registerCard(client, prepared.data, card, browser);

    expect(result.kind).toBe("registered");
    const body = String(client.mock.calls[1]![1]!.body);
    expect(body).not.toContain("4242424242424242");
    expect(body).not.toContain('"123"');
    expect(JSON.parse(body)).toEqual({
      data: {
        type: "CARD",
        token: "tok_1",
        brand: "VISA",
        last4: "4242",
        expiryMonth: "02",
        expiryYear: "30",
        cardHolder: "Ana",
        acceptanceToken: "acc",
        personalDataToken: "per",
        browserInfo: browser,
      },
    });
  });
});
