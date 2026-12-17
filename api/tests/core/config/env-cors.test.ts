import { describe, expect, it } from "vitest";
import { parseCorsAllowedOrigins } from "../../../src/core/config/env.js";

// OWASP B2: orígenes CORS por entorno, sin dominios de desarrollo en
// producción.
describe("parseCorsAllowedOrigins", () => {
  it("sin variable: desarrollo permite el origen Vite local, producción ninguno", () => {
    expect(parseCorsAllowedOrigins(undefined, false)).toEqual([
      "http://localhost:4300",
    ]);
    expect(parseCorsAllowedOrigins(undefined, true)).toEqual([]);
    expect(parseCorsAllowedOrigins("", true)).toEqual([]);
    expect(parseCorsAllowedOrigins("  ", false)).toHaveLength(1);
  });

  it("con variable manda la lista, normalizada a origen", () => {
    expect(
      parseCorsAllowedOrigins(
        "https://app.repairops.com.co, https://app.repairops.com.mx/",
        true,
      ),
    ).toEqual(["https://app.repairops.com.co", "https://app.repairops.com.mx"]);
  });

  it.each([
    "app.repairops.com.co",
    "https://app.repairops.com.co/ruta",
    "https://user:pass@app.repairops.com.co",
    "ftp://app.repairops.com.co",
    "*",
  ])("rechaza %s", (origin) => {
    expect(() => parseCorsAllowedOrigins(origin, true)).toThrow(/CORS_ALLOWED_ORIGINS/);
  });
});
