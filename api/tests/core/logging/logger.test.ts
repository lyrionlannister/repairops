import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../../src/core/logging/logger.js";
import { runWithRequestMeta } from "../../../src/core/http/request-context.js";
import { runWithTenant } from "../../../src/core/tenancy/tenant-context.js";
import { rememberTenantPublicId } from "../../../src/core/tenancy/tenant-public-ids.js";

const capture = (method: "error" | "warn" | "log", run: () => void): Record<string, unknown> => {
  const spy = vi.spyOn(console, method).mockImplementation(() => undefined);
  run();
  expect(spy).toHaveBeenCalledTimes(1);
  return JSON.parse(spy.mock.calls[0]?.[0] as string) as Record<string, unknown>;
};

afterEach(() => vi.restoreAllMocks());

describe("logger", () => {
  it("cada línea lleva fecha, nivel, servicio y el contexto de la petición", () => {
    const line = capture("error", () =>
      runWithRequestMeta(
        { ip: null, userAgent: null, requestId: "req-1", action: "POST /ventas", tenantId: "t-pub", userId: "u-pub" },
        () => logger.error("Falló la venta", new Error("sin caja")),
      ),
    );
    expect(line).toMatchObject({
      level: "error",
      service: "repairops-api",
      message: "Falló la venta",
      requestId: "req-1",
      action: "POST /ventas",
      tenantId: "t-pub",
      userId: "u-pub",
      error: { name: "Error", message: "sin caja" },
    });
    expect(new Date(line["timestamp"] as string).toISOString()).toBe(line["timestamp"]);
  });

  it("en un job usa el id público del taller y nunca el interno", () => {
    rememberTenantPublicId("990077", "taller-publico");
    const known = capture("log", () => runWithTenant("990077", () => logger.info("Cobro hecho")));
    expect(known["tenantId"]).toBe("taller-publico");
    vi.restoreAllMocks();
    const unknown = capture("log", () => runWithTenant("990078", () => logger.info("Cobro hecho")));
    expect(JSON.stringify(unknown)).not.toContain("990078");
  });

  it("oculta secretos y descarta los campos extra de un error", () => {
    const error = Object.assign(new Error("falló"), { code: "23505", parameters: ["5215512345678"] });
    const line = capture("warn", () =>
      logger.warn("Aviso", { accessToken: "abc", nested: { password: "xyz", ok: 1 } }, error),
    );
    expect(line).toMatchObject({ accessToken: "[oculto]", nested: { password: "[oculto]", ok: 1 }, error: { code: "23505" } });
    expect(JSON.stringify(line)).not.toMatch(/abc|xyz|5215512345678/);
  });

  it("un campo propio no puede suplantar el contexto ni partir la línea", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    logger.warn("Aviso\nfalso", { level: "info", requestId: "otro" });
    const raw = spy.mock.calls[0]?.[0] as string;
    expect(raw).not.toContain("\n");
    expect(JSON.parse(raw)).toMatchObject({ level: "warn", detail_level: "info", detail_requestId: "otro" });
  });
});
