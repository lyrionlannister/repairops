import { describe, expect, it } from "vitest";
import {
  emptyFiscalForm,
  fiscalCountryOf,
  fiscalPayload,
  validateFiscalForm,
} from "../src/app_platform/billing/utils/fiscal-profile";

const mx = {
  ...emptyFiscalForm,
  legalName: "Taller Uno",
  email: "cobros@taller.mx",
  identification: "XAXX010101000",
  taxRegime: "601",
  postalCode: "06600",
};
const co = {
  ...emptyFiscalForm,
  legalName: "Taller Uno",
  email: "cobros@taller.co",
  identificationType: "31",
  identification: "900123456-7",
  municipalityCode: "11001",
};

describe("perfil fiscal", () => {
  it("el país sale de la moneda del plan", () => {
    expect(fiscalCountryOf("COP")).toBe("CO");
    expect(fiscalCountryOf("MXN")).toBe("MX");
  });

  it("México: valida RFC, régimen y código postal", () => {
    expect(validateFiscalForm("MX", mx)).toEqual({});
    expect(validateFiscalForm("MX", { ...mx, identification: "xaxx010101000" })).toEqual({});
    expect(
      validateFiscalForm("MX", { ...mx, identification: "XAXX0101" }).identification,
    ).toBeTruthy();
    expect(validateFiscalForm("MX", { ...mx, taxRegime: "60" }).taxRegime).toBeTruthy();
    expect(validateFiscalForm("MX", { ...mx, postalCode: "123" }).postalCode).toBeTruthy();
  });

  it("Colombia: valida tipo de documento y municipio de 5 dígitos", () => {
    expect(validateFiscalForm("CO", co)).toEqual({});
    expect(
      validateFiscalForm("CO", { ...co, municipalityCode: "1100" }).municipalityCode,
    ).toBeTruthy();
    expect(
      validateFiscalForm("CO", { ...co, identificationType: "" }).identificationType,
    ).toBeTruthy();
    expect(validateFiscalForm("CO", { ...co, legalName: " a " }).legalName).toBeTruthy();
    expect(validateFiscalForm("CO", { ...co, email: "x" }).email).toBeTruthy();
  });

  it("solo envía los campos del país, recortados y con el RFC en mayúsculas", () => {
    expect(
      fiscalPayload("MX", { ...mx, identification: " xaxx010101000 ", municipalityCode: "11001" }),
    ).toEqual({
      personType: "natural",
      legalName: "Taller Uno",
      email: "cobros@taller.mx",
      identification: "XAXX010101000",
      taxRegime: "601",
      postalCode: "06600",
    });
    expect(fiscalPayload("CO", co)).not.toHaveProperty("taxRegime");
  });
});
