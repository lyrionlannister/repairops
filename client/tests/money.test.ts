import { describe, expect, it } from "vitest";
import {
  centsToAmount,
  lineCents,
  percentCents,
  sumCents,
  toCents,
} from "../src/core/common/utils/money";

describe("dinero en centavos", () => {
  it("lee texto y números sin perder centavos", () => {
    expect(toCents("1234.56")).toBe(123456);
    expect(toCents(0.29)).toBe(29);
    expect(toCents("1.005")).toBe(101);
    expect(toCents("-1.005")).toBe(-101);
    expect(toCents(".5")).toBe(50);
    expect(toCents("7.")).toBe(700);
  });

  it("trata lo vacío o inválido como cero", () => {
    for (const value of ["", "  ", ".", "-", "abc", "1,5", null, undefined, NaN]) {
      expect(centsToAmount(toCents(value))).toBe("0.00");
    }
  });

  it("suma exacto donde el flotante falla", () => {
    expect(sumCents([0.1, 0.2])).toBe(toCents("0.3"));
    expect(sumCents(Array.from({ length: 100 }, () => "0.07"))).toBe(700);
  });

  it("redondea cada línea antes de sumar, como el servidor", () => {
    expect(lineCents("10.005", 1)).toBe(1001);
    expect(lineCents("10.005", 3)).toBe(3002);
    expect(lineCents("19.99", "3")).toBe(5997);
  });

  it("calcula el impuesto con mitad hacia arriba", () => {
    expect(percentCents(10000, 16)).toBe(1600);
    expect(percentCents(3, 16)).toBe(0);
    expect(percentCents(50, "1")).toBe(1);
    expect(percentCents(1050, "8.25")).toBe(87);
    expect(percentCents(10000, 0)).toBe(0);
  });

  it("escribe siempre dos decimales", () => {
    expect(centsToAmount(0)).toBe("0.00");
    expect(centsToAmount(5)).toBe("0.05");
    expect(centsToAmount(-5)).toBe("-0.05");
    expect(centsToAmount(123456)).toBe("1234.56");
  });
});
