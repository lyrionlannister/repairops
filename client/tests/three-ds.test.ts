import { describe, expect, it } from "vitest";
import {
  challengeHtml,
  decodeChallengeHtml,
  failureMessage,
} from "../src/app_platform/billing/utils/three-ds";
import { cancelRenewalMessage, renewalSummary } from "../src/app_platform/billing/utils/subscription";
import type { PlanSummary } from "../src/app_platform/billing/types/plan";
import type { WompiCardAttempt } from "../src/app_platform/billing/types/wompi";

const attempt = (partial: Partial<WompiCardAttempt>): WompiCardAttempt => ({
  id: "a",
  status: "pending",
  failureReason: null,
  paymentSource: {
    type: "CARD",
    brand: "MASTERCARD",
    lastFour: "0446",
    expMonth: 12,
    expYear: 2030,
    autoCharge: true,
  },
  challenge: null,
  ...partial,
});

const summary = (partial: Partial<PlanSummary>): PlanSummary => ({
  plan: { key: "basico", name: "Básico", maxUsers: 1, maxBranches: 1 },
  status: "active",
  billingProvider: "wompi",
  currency: "COP",
  currentPeriodEnd: "2027-01-15T12:00:00.000Z",
  billingInterval: "month",
  pendingPlan: null,
  cancelAtPeriodEnd: false,
  extraUsers: 0,
  extraBranches: 0,
  limits: null,
  usage: { users: 1, branches: 1 },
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
    const challenge = { step: "CHALLENGE", stepStatus: "PENDING", html: "&lt;p&gt;" };
    expect(challengeHtml(attempt({ challenge }))).toBe("<p>");
    expect(challengeHtml(attempt({ challenge: { ...challenge, step: "AUTHENTICATION" } }))).toBeNull();
    expect(challengeHtml(attempt({ status: "failed", challenge }))).toBeNull();
    expect(challengeHtml(attempt({}))).toBeNull();
  });

  it("cada motivo de fallo tiene su propio mensaje", () => {
    const reasons = ["declined", "authentication_error", "not_supported", "expired"] as const;
    expect(new Set(reasons.map(failureMessage)).size).toBe(reasons.length);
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
