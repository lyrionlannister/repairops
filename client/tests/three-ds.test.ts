import { describe, expect, it } from "vitest";
import {
  challengeHtml,
  decodeChallengeHtml,
  failureMessage,
} from "../src/app_platform/billing/utils/three-ds";
import {
  cancelRenewalMessage,
  renewalSummary,
} from "../src/app_platform/billing/utils/subscription";
import type { PlanSummary } from "../src/app_platform/billing/types/plan";
import type { PaymentMethod } from "../src/app_platform/billing/types/payment-method";

const method = (partial: Partial<PaymentMethod>): PaymentMethod => ({
  id: "a",
  status: "pending_authentication",
  failureReason: null,
  brand: "MASTERCARD",
  last4: "0446",
  expiryMonth: "12",
  expiryYear: "30",
  autoCharge: true,
  ...partial,
});

const summary = (partial: Partial<PlanSummary>): PlanSummary => ({
  plan: { key: "basico", name: "Básico", maxUsers: 1, maxBranches: 1 },
  status: "active",
  currency: "COP",
  currentPeriodEnd: "2027-01-15T12:00:00.000Z",
  billingInterval: "month",
  pendingPlan: null,
  cancelAtPeriodEnd: false,
  extraUsers: 0,
  extraBranches: 0,
  limits: null,
  usage: { users: 1, branches: 1 },
  customerReady: true,
  checkoutUrl: null,
  processing: false,
  country: "CO",
  pendingCharges: [],
  lastCharge: null,
  lastFailure: null,
  ...partial,
});

describe("HTML del desafío 3DS", () => {
  it("decodifica una sola vez las entidades escapadas", () => {
    expect(decodeChallengeHtml("&lt;p title=&quot;a&quot;&gt;x &amp;lt; y&lt;/p&gt;")).toBe(
      '<p title="a">x &lt; y</p>',
    );
  });

  it("deja igual el HTML que ya viene sin escapar", () => {
    expect(decodeChallengeHtml("<p>a &amp; b</p>")).toBe("<p>a &amp; b</p>");
  });

  it("solo se muestra mientras está pendiente y en un paso del navegador", () => {
    const threeDs = { step: "CHALLENGE", stepStatus: "PENDING", html: "&lt;p&gt;" };
    expect(challengeHtml(method({ threeDs }))).toBe("<p>");
    expect(challengeHtml(method({ threeDs: { ...threeDs, step: "AUTHENTICATION" } }))).toBeNull();
    expect(challengeHtml(method({ status: "declined", threeDs }))).toBeNull();
    expect(challengeHtml(method({}))).toBeNull();
  });

  it("muestra el motivo del rechazo y uno genérico si no llega", () => {
    expect(failureMessage("La autenticación del titular falló")).toBe(
      "La autenticación del titular falló",
    );
    expect(failureMessage(null)).toContain("otra tarjeta");
  });
});

describe("Textos de la renovación", () => {
  it("avisa la cancelación, el cambio programado y el pago vencido", () => {
    expect(renewalSummary(summary({ cancelAtPeriodEnd: true }))).toContain("no haremos más cobros");
    expect(
      renewalSummary(
        summary({ pendingPlan: { key: "cadena", name: "Cadena", billingInterval: "year" } }),
      ),
    ).toContain("Cadena anual");
    expect(renewalSummary(summary({ status: "past_due" }))).toContain("falta el pago");
  });

  it("cancelar vencido advierte la suspensión inmediata", () => {
    expect(cancelRenewalMessage(summary({ status: "past_due" }))).toContain("aplica de inmediato");
    expect(cancelRenewalMessage(summary({}))).toContain("15 de enero de 2027");
  });
});
