// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBillingAction } from "../src/app_platform/billing/hooks/use-billing-action";
import { useExtras } from "../src/app_platform/billing/hooks/use-extras";
import { useFiscalProfile } from "../src/app_platform/billing/hooks/use-fiscal-profile";
import { usePaymentMethod } from "../src/app_platform/billing/hooks/use-payment-method";
import { useRenewal } from "../src/app_platform/billing/hooks/use-renewal";
import { useSubscriptionPage } from "../src/app_platform/billing/hooks/use-subscription-page";

const server = vi.hoisted(() => ({
  calls: [] as string[],
  reply: undefined as unknown as (call: string) => Response,
}));
const client = vi.hoisted(() => ({
  apiClient: async (path: string, options?: RequestInit) => {
    const call = `${options?.method ?? "GET"} ${path}`;
    server.calls.push(call);
    return server.reply(call);
  },
}));
vi.mock("@common/hooks/use-api-client", () => ({ useApiClient: () => client }));
vi.mock("@common/hooks/use-permissions", () => ({ usePermissions: () => ({ can: () => true }) }));

const json = (body: unknown, status = 200) => Response.json(body, { status });
const count = (call: string) => server.calls.filter((each) => each === call).length;
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const plan = (partial: object = {}) => ({
  plan: { key: "basico", name: "Básico" },
  status: "active",
  currency: "COP",
  country: "CO",
  cancelAtPeriodEnd: false,
  pendingPlan: null,
  billingInterval: "month",
  customerReady: true,
  checkoutUrl: null,
  processing: false,
  pendingCharges: [],
  lastCharge: null,
  lastFailure: null,
  ...partial,
});

/** `GET /billing/plan` devuelve `before` hasta el POST y `after` desde ahí. */
const billingServer = (before: object, after: object) => {
  server.reply = (call) => {
    if (call === "GET /billing/plan")
      return json(server.calls.some((each) => each.startsWith("POST")) ? after : before);
    if (call === "GET /billing/extras")
      return json([{ kind: "user", price: "10.00", currency: "COP" }]);
    return json({ processing: true }, 202);
  };
};

const failure = { operation: "cancel", code: "NOTHING_DUE", at: "2027-01-01T00:00:00.000Z" };

beforeEach(() => {
  vi.useFakeTimers();
  server.calls.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const renewalHook = () =>
  renderHook(() => {
    const billing = useBillingAction();
    return { billing, renewal: useRenewal(billing) };
  });

const extrasHook = () =>
  renderHook(() => {
    const billing = useBillingAction();
    return { billing, extras: useExtras(billing) };
  });

describe("rechazos", () => {
  it("corta el sondeo y muestra el motivo según el código", async () => {
    billingServer(plan(), plan({ lastFailure: failure }));
    const { result } = renewalHook();
    act(() => void result.current.renewal.cancelRenewal());
    await tick(3000);
    expect(result.current.billing.progress).toBe("failed");
    expect(result.current.billing.message).toBe("No hay ningún pago pendiente.");
    expect(result.current.billing.busy).toBe(false);
  });

  it("con un código desconocido usa el texto genérico", async () => {
    billingServer(plan(), plan({ lastFailure: { ...failure, code: "ALGO_NUEVO" } }));
    const { result } = renewalHook();
    act(() => void result.current.renewal.cancelRenewal());
    await tick(3000);
    expect(result.current.billing.message).toBe("No se pudo completar, intenta de nuevo");
  });

  it("sin motivo nuevo y sin lograrlo, falla al segundo sondeo sin procesar", async () => {
    billingServer(plan({ lastFailure: failure }), plan({ lastFailure: failure }));
    const { result } = renewalHook();
    act(() => void result.current.renewal.cancelRenewal());
    await tick(6000);
    expect(result.current.billing.progress).toBe("failed");
    expect(result.current.billing.message).toBe("No se pudo completar, intenta de nuevo");
  });
});

const pending = (chargeId: string, kind: string, itemCode: string) => ({
  chargeId,
  kind,
  itemCode,
  checkoutUrl: `https://pago.test/${chargeId}`,
});

describe("cobros pendientes por cobro", () => {
  const overdue = pending("sub", "subscription", "basico-month");

  it("ofrece el enlace de la compra, no el de la suscripción vencida", async () => {
    billingServer(
      plan({ checkoutUrl: overdue.checkoutUrl, pendingCharges: [overdue], processing: true }),
      plan({
        checkoutUrl: overdue.checkoutUrl,
        pendingCharges: [overdue, pending("extra", "extra", "extra-user")],
        processing: true,
      }),
    );
    const { result } = extrasHook();
    await tick(0);
    act(() => void result.current.extras.buy());
    await tick(3000);
    expect(result.current.billing.progress).toBe("checkout");
    expect(result.current.billing.checkoutUrl).toBe("https://pago.test/extra");
  });

  it.each([
    ["approved", null, "done", "Compra aplicada"],
    ["declined", "Fondos insuficientes", "failed", "Fondos insuficientes"],
  ])("una compra %s se informa", async (status, failureReason, progress, message) => {
    const lastCharge = { itemCode: "extra-user", status, failureReason, occurredAt: "2027-01-02" };
    billingServer(plan(), plan({ lastCharge, processing: true }));
    const { result } = extrasHook();
    await tick(0);
    act(() => void result.current.extras.buy());
    await tick(3000);
    expect(result.current.billing.progress).toBe(progress);
    expect(result.current.billing.message).toBe(message);
  });
});

describe("sondeo del plan", () => {
  it("se aborta al desmontar", async () => {
    billingServer(plan(), plan({ processing: true }));
    const { result, unmount } = extrasHook();
    await tick(0);
    act(() => void result.current.extras.buy());
    await tick(3000);
    unmount();
    const before = count("GET /billing/plan");
    await tick(30_000);
    expect(count("GET /billing/plan")).toBe(before);
  });

  it("se retoma al recargar la página con una orden en curso", async () => {
    server.reply = () => json(plan({ processing: true }));
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(MemoryRouter, null, children);
    const { result } = renderHook(() => useSubscriptionPage(), { wrapper });
    await tick(0);
    await tick(6000);
    expect(result.current.billing.progress).toBe("processing");
    expect(count("GET /billing/plan")).toBe(3);
  });
});

const method = (status: string) => ({ id: "m1", status, brand: "VISA", last4: "4242" });
const REFRESH = "POST /billing/payment-method/m1/refresh";

describe("recarga con un pago pendiente", () => {
  it("no sondea: la tarjeta de pago ya ofrece el enlace", async () => {
    const charge = pending("sub", "subscription", "basico-month");
    server.reply = () => json(plan({ processing: true, pendingCharges: [charge] }));
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(MemoryRouter, null, children);
    const { result } = renderHook(() => useSubscriptionPage(), { wrapper });
    await tick(9000);
    expect(result.current.billing.progress).toBe("idle");
    expect(count("GET /billing/plan")).toBe(1);
  });
});

describe("verificación del banco", () => {
  const start = async (refresh: () => Response) => {
    server.reply = (call) =>
      call === REFRESH ? refresh() : json({ paymentMethod: method("pending_authentication") });
    const report = () => {};
    const hook = renderHook(() => usePaymentMethod(report));
    await tick(0);
    return hook;
  };

  it("consulta hasta que el método queda disponible", async () => {
    let polls = 0;
    const { result } = await start(() =>
      json(method(++polls < 2 ? "pending_authentication" : "available")),
    );
    await tick(10_000);
    expect(count(REFRESH)).toBe(2);
    expect(result.current.method?.status).toBe("available");
  });

  it("al llegar al tope deja de consultar y lo dice, aunque refresh falle", async () => {
    const { result } = await start(() => json({ error: "x" }, 500));
    await tick(150 * 2500 + 5000);
    expect(count(REFRESH)).toBe(150);
    expect(result.current.verifyTimedOut).toBe(true);
  });
});

describe("perfil fiscal sin guardar", () => {
  it("un 404 deja el formulario vacío y sin error", async () => {
    server.reply = () => json({ error: "Perfil fiscal no encontrado" }, 404);
    const { result } = renderHook(() => useFiscalProfile(true, "CO", () => {}));
    await tick(0);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.form.legalName).toBe("");
  });
});
