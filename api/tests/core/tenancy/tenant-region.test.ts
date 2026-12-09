import { describe, expect, it } from "vitest";
import {
  countryForHost,
  resolveRegistrationRegion,
} from "../../../src/core/tenancy/tenant-region.js";

describe("countryForHost", () => {
  it.each([
    ["app.kaltrafix.mx", "MX"],
    ["kaltrafix.mx", "MX"],
    ["taller.app.kaltrafix.mx", "MX"],
    ["APP.KALTRAFIX.MX", "MX"],
    ["app.kaltrafix.mx:443", "MX"],
    ["app.kaltrafix.mx.", "MX"],
    ["app.kaltrafix.com.mx", "MX"],
  ])("%s es México", (host, expected) => {
    expect(countryForHost(host)).toBe(expected);
  });

  it.each([
    ["app.kaltrafix.com.co", "CO"],
    ["app.kaltrafix.com", "CO"],
    ["app.kaltrafix.mx.evil.com", "CO"],
    ["appmx", "CO"],
    ["localhost:5173", "CO"],
    ["", "CO"],
    [undefined, "CO"],
  ])("%s es Colombia", (host, expected) => {
    expect(countryForHost(host)).toBe(expected);
  });
});

describe("resolveRegistrationRegion", () => {
  it("ata pasarela y moneda al país", () => {
    expect(resolveRegistrationRegion("app.local.kaltrafix.mx")).toEqual({
      country: "MX",
      billingProvider: "stripe",
      currency: "MXN",
    });
    expect(resolveRegistrationRegion("app.local.kaltrafix.co")).toEqual({
      country: "CO",
      billingProvider: "wompi",
      currency: "COP",
    });
  });
});
