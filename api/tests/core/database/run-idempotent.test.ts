import { describe, expect, it, vi } from "vitest";
import { hashPayload, runIdempotent } from "../../../src/core/database/run-idempotent.js";

describe("runIdempotent", () => {
  const payload = { amount: 5, items: [{ id: "1", quantity: 2 }] };

  it("la huella ignora el orden de las claves y los campos vacíos, no los datos", () => {
    const hash = hashPayload(payload);
    expect(hashPayload({ items: [{ quantity: 2, id: "1" }], amount: 5, note: null })).toBe(hash);
    expect(hashPayload({ ...payload, note: undefined })).toBe(hash);
    expect(hashPayload({ ...payload, amount: 6 })).not.toBe(hash);
    expect(hashPayload({ ...payload, items: [{ id: "1", quantity: 3 }] })).not.toBe(hash);
  });

  it("sin clave ejecuta siempre", async () => {
    const run = vi.fn(async () => ({ id: "1" }));
    const find = vi.fn(async () => null);
    await runIdempotent(null, payload, find, run);
    expect(run).toHaveBeenCalledWith(null);
    expect(find).not.toHaveBeenCalled();
  });

  it("quien pierde la carrera con otros datos recibe el conflicto, no el registro ajeno", async () => {
    const winner = { id: "1", idempotencyHash: hashPayload({ amount: 9 }) };
    const find = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(winner);
    const run = () => Promise.reject(new Error("unique"));
    await expect(runIdempotent("k", payload, find, run)).rejects.toMatchObject({ status: 409 });
  });

  it("sin datos que comparar devuelve el registro existente", async () => {
    const existing = { id: "1", idempotencyHash: hashPayload({ amount: 9 }) };
    const run = vi.fn();
    expect(await runIdempotent("k", null, async () => existing, run)).toBe(existing);
    expect(run).not.toHaveBeenCalled();
  });
});
