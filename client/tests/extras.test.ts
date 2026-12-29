import { describe, expect, it } from "vitest";
import { extraTotal, parseQuantity } from "../src/app_platform/billing/utils/extras";

describe("extras", () => {
  it("acepta de 1 a 1000 enteros", () => {
    expect(parseQuantity("1")).toBe(1);
    expect(parseQuantity("1000")).toBe(1000);
  });

  it.each(["0", "1001", "-1", "1.5", "", "abc", "1e2"])("bloquea %s", (value) => {
    expect(parseQuantity(value)).toBeNull();
  });

  it("calcula el total como string decimal", () => {
    expect(extraTotal("19.99", 3)).toBe("59.97");
    expect(extraTotal("0.10", 1000)).toBe("100.00");
  });
});
