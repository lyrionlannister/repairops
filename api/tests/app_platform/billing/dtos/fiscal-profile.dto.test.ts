import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it } from "vitest";
import {
  CoFiscalProfileDto,
  MxFiscalProfileDto,
} from "../../../../src/app_platform/billing/dtos/fiscal-profile.dto.js";

const co = {
  personType: "legal",
  identificationType: "31",
  identification: "900123456-7",
  legalName: "Taller de ejemplo SAS",
  municipalityCode: "11001",
  email: "facturas@example.com",
};

const mx = {
  personType: "natural",
  identification: "GODE561231GR8",
  legalName: "Taller de ejemplo",
  taxRegime: "612",
  postalCode: "06700",
  email: "facturas@example.com",
};

const invalidFields = async (type: typeof CoFiscalProfileDto | typeof MxFiscalProfileDto, body: object) =>
  (await validate(plainToInstance(type, body) as object, { whitelist: true })).map((e) => e.property);

describe("CoFiscalProfileDto", () => {
  it.each(["13", "22", "31", "41", "42", "47", "48", "50", "91"])(
    "acepta el tipo de identificación %s",
    async (identificationType) => {
      expect(await invalidFields(CoFiscalProfileDto, { ...co, identificationType })).toEqual([]);
    },
  );

  it.each([
    ["personType", "otro"],
    ["identificationType", "99"],
    ["identification", "1234"],
    ["identification", "1".repeat(21)],
    ["identification", "900.123.456"],
    ["legalName", "A"],
    ["legalName", "   "],
    ["legalName", "a".repeat(201)],
    ["municipalityCode", "1100"],
    ["email", "no-es-correo"],
  ])("rechaza %s = %j", async (field, value) => {
    expect(await invalidFields(CoFiscalProfileDto, { ...co, [field]: value })).toEqual([field]);
  });

  it("exige todos los campos", async () => {
    expect((await invalidFields(CoFiscalProfileDto, {})).sort()).toEqual(Object.keys(co).sort());
  });
});

describe("MxFiscalProfileDto", () => {
  it.each(["GODE561231GR8", "ABC680524P76", "Ñ&A010101AB1"])("acepta el RFC %s", async (rfc) => {
    expect(await invalidFields(MxFiscalProfileDto, { ...mx, identification: rfc })).toEqual([]);
  });

  it.each([
    ["personType", "otro"],
    ["identification", "gode561231gr8"],
    ["identification", "GODE561231"],
    ["legalName", "A"],
    ["taxRegime", "61"],
    ["postalCode", "6700"],
    ["email", "no-es-correo"],
  ])("rechaza %s = %j", async (field, value) => {
    expect(await invalidFields(MxFiscalProfileDto, { ...mx, [field]: value })).toEqual([field]);
  });

  it("exige todos los campos", async () => {
    expect((await invalidFields(MxFiscalProfileDto, {})).sort()).toEqual(Object.keys(mx).sort());
  });
});
