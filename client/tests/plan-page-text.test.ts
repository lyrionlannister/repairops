import { describe, expect, it } from "vitest";
import { afterPlanSelected, isPlanSettled } from "../src/identity/auth/utils/plan-page-text";
import type { PlanSummary } from "../src/app_platform/billing/types/plan";

const plan = (partial: Partial<PlanSummary>) =>
  ({
    status: "active",
    pendingPlan: null,
    processing: false,
    checkoutUrl: null,
    ...partial,
  }) as PlanSummary;

describe("después de elegir plan", () => {
  it("el alta no termina mientras siga incompleta y sin enlace", () => {
    expect(isPlanSettled(false)(plan({ status: "incomplete" }))).toBe(false);
    expect(
      isPlanSettled(false)(plan({ status: "incomplete", checkoutUrl: "https://p.test" })),
    ).toBe(true);
    expect(isPlanSettled(false)(plan({ status: "trialing" }))).toBe(true);
    expect(isPlanSettled(true)(plan({ processing: true }))).toBe(false);
  });

  it("avisa prueba iniciada o cambio programado solo si ocurrió", () => {
    expect(afterPlanSelected(false, plan({ status: "trialing" }))).toBe(
      "/platform/subscription?trial=started",
    );
    expect(
      afterPlanSelected(
        true,
        plan({ pendingPlan: { key: "cadena", name: "Cadena", billingInterval: "year" } }),
      ),
    ).toBe("/platform/subscription?plan=scheduled");
    expect(afterPlanSelected(true, plan({}))).toBe("/platform/subscription");
  });
});
