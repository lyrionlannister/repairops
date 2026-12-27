import { describe, expect, it } from "vitest";
import { formBalanceCents, uncollectedCents } from "../src/commerce/repair-notes/utils/note-balance";
import { selectableStatuses } from "../src/commerce/repair-notes/utils/selectable-statuses";

describe("saldo de una nota entregada", () => {
  it("descuenta el anticipo solo si la nota lo requiere", () => {
    expect(formBalanceCents({ totalValue: "350.10", requiresAdvance: true, advanceValue: "100.05" })).toBe(25005);
    expect(formBalanceCents({ totalValue: "350.10", requiresAdvance: false, advanceValue: "100" })).toBe(35010);
    expect(formBalanceCents({ totalValue: "50", requiresAdvance: true, advanceValue: "80" })).toBe(0);
  });

  it("cuenta como registrado todo pago, también el crédito", () => {
    expect(uncollectedCents("300.00", [])).toBe(30000);
    expect(uncollectedCents("300.00", [{ kind: "advance", amount: "100.00" }])).toBe(20000);
    expect(
      uncollectedCents("300.00", [
        { kind: "advance", amount: "100.00" },
        { kind: "delivery", amount: "200.00" },
      ]),
    ).toBe(0);
  });
});

describe("estados que se pueden elegir", () => {
  it("al crear ofrece Entregado solo a quien puede entregar", () => {
    expect(selectableStatuses({ status: "received", isEdit: false, canDeliver: true })).toContain("delivered");
    expect(selectableStatuses({ status: "received", isEdit: false, canDeliver: false })).not.toContain("delivered");
  });

  it("al editar no permite entregar sin pasar por el cobro", () => {
    expect(selectableStatuses({ status: "done", isEdit: true, canDeliver: true })).not.toContain("delivered");
    expect(selectableStatuses({ status: "delivered", isEdit: true, canDeliver: true })).toContain("delivered");
  });
});
