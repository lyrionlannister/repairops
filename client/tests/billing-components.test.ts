import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BillingNotice } from "../src/app_platform/billing/components/billing-notice";
import { ExtrasForm } from "../src/app_platform/billing/components/extras-form";
import { FiscalProfileForm } from "../src/app_platform/billing/components/fiscal-profile-form";
import { emptyFiscalForm } from "../src/app_platform/billing/utils/fiscal-profile";

const render = <P extends object>(component: (props: P) => unknown, props: P) =>
  renderToStaticMarkup(createElement(component as never, props as never));

const notice = { progress: "idle" as const, checkoutUrl: null, message: null, unavailable: false };

describe("aviso de cobro", () => {
  it("muestra procesando, el enlace, la espera agotada y cobros no disponibles", () => {
    expect(render(BillingNotice, notice)).toBe("");
    expect(render(BillingNotice, { ...notice, progress: "processing" })).toContain("Procesando");
    expect(
      render(BillingNotice, { ...notice, progress: "checkout", checkoutUrl: "https://p.test/1" }),
    ).toContain('href="https://p.test/1"');
    expect(render(BillingNotice, { ...notice, progress: "timeout" })).toContain(
      "Seguimos procesando",
    );
    expect(render(BillingNotice, { ...notice, unavailable: true })).toContain("no disponibles");
  });
});

const extras = {
  options: [{ kind: "user" as const, price: "10000.00", currency: "COP" as const }],
  kind: "user" as const,
  quantity: "2",
  busy: false,
  canManage: true,
  onKind: vi.fn(),
  onQuantity: vi.fn(),
  onBuy: vi.fn(),
};

describe("formulario de extras", () => {
  const buyDisabled = (quantity: string) =>
    /<button[^>]*type="submit"[^>]*disabled=""/.test(render(ExtrasForm, { ...extras, quantity }));

  it("bloquea 0 y 1001", () => {
    expect(buyDisabled("2")).toBe(false);
    expect(buyDisabled("0")).toBe(true);
    expect(buyDisabled("1001")).toBe(true);
  });

  it("muestra precio unitario y total", () => {
    const html = render(ExtrasForm, extras);
    expect(html).toContain("10.000");
    expect(html).toContain("20.000");
  });
});

const form = {
  form: emptyFiscalForm,
  errors: {},
  saving: false,
  onChange: vi.fn(),
  onSubmit: vi.fn(),
};

describe("formulario fiscal", () => {
  it("pide los campos del país", () => {
    const co = render(FiscalProfileForm, { ...form, country: "CO" as const });
    expect(co).toContain("municipio");
    expect(co).not.toContain("Régimen fiscal");
    const mx = render(FiscalProfileForm, { ...form, country: "MX" as const });
    expect(mx).toContain("RFC");
    expect(mx).toContain("Régimen fiscal");
    expect(mx).not.toContain("municipio");
  });
});
