import { describe, expect, it } from "vitest";
import { planGoal } from "../src/app_platform/billing/utils/billing-goal";
import { afterPlanSelected } from "../src/identity/auth/utils/plan-page-text";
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
  it("el alta no termina hasta que el plan pedido queda vigente", () => {
    const goal = planGoal("cadena", "year");
    if (goal.kind !== "subscription") throw new Error(goal.kind);
    const chosen = { key: "cadena" as const, name: "Cadena" };
    expect(goal.isMet(plan({ status: "incomplete" }))).toBe(false);
    expect(
      goal.isMet(
        plan({ plan: { ...chosen, maxUsers: null, maxBranches: null }, billingInterval: "year" }),
      ),
    ).toBe(true);
    expect(goal.isMet(plan({ pendingPlan: { ...chosen, billingInterval: "year" } }))).toBe(true);
  });

  it("avisa prueba iniciada o cambio programado solo si ocurrió", () => {
    expect(afterPlanSelected(false, plan({ status: "trialing" }))).toBe("/home?trial=started");
    expect(
      afterPlanSelected(
        true,
        plan({ pendingPlan: { key: "cadena", name: "Cadena", billingInterval: "year" } }),
      ),
    ).toBe("/platform/subscription?plan=scheduled");
    expect(afterPlanSelected(true, plan({}))).toBe("/platform/subscription");
  });
});
