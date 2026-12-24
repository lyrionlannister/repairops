import { describe, expect, it, vi } from "vitest";
import {
  AUDIT_ACTIONS,
  AuditLogService,
} from "../../../src/core/audit/services/audit-log.service.js";
import type { AuditLogDao } from "../../../src/core/audit/daos/audit-log.dao.js";
import { runWithRequestMeta } from "../../../src/core/http/request-context.js";

// OWASP B4: IP/user-agent en cada evento y alerta en fallos repetidos.
function makeService(overrides: Partial<AuditLogDao> = {}) {
  const dao = {
    create: vi.fn().mockResolvedValue({}),
    countRecentAuthFailures: vi.fn().mockResolvedValue(0),
    ...overrides,
  };
  return { dao, service: new AuditLogService(dao as unknown as AuditLogDao) };
}

describe("AuditLogService (OWASP B4)", () => {
  it("guarda IP y user-agent del contexto de la petición", async () => {
    const { dao, service } = makeService();
    await runWithRequestMeta({ ip: "203.0.113.9", userAgent: "Mozilla/5.0" }, () =>
      service.record({
        tenantId: "1",
        action: AUDIT_ACTIONS.PLATFORM_TENANT_CREATED,
        entity: "tenant",
        entityId: "t1",
      }),
    );
    expect(dao.create).toHaveBeenCalledWith(
      expect.objectContaining({ ip: "203.0.113.9", userAgent: "Mozilla/5.0" }),
    );
  });

  it("sin contexto quedan nulos; explícitos mandan y se truncan", async () => {
    const { dao, service } = makeService();
    await service.record({ action: "x.y", entity: "z" });
    expect(dao.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ ip: null, userAgent: null }),
    );
    await service.record({
      action: "x.y",
      entity: "z",
      ip: "2001:db8::1",
      userAgent: "u".repeat(600),
    });
    const saved = dao.create.mock.calls.at(-1)?.[0] as { ip: string; userAgent: string };
    expect(saved.ip).toBe("2001:db8::1");
    expect(saved.userAgent).toHaveLength(512);
  });

  it("alerta al quinto fallo de login en la ventana, no antes", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { dao, service } = makeService({
        countRecentAuthFailures: vi.fn().mockResolvedValue(4),
      });
      await service.record({
        action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
        entity: "user",
        actorEmail: "ana@example.com",
      });
      expect(errorSpy).not.toHaveBeenCalled();

      (dao.countRecentAuthFailures as ReturnType<typeof vi.fn>).mockResolvedValue(5);
      await runWithRequestMeta({ ip: "203.0.113.9", userAgent: null }, () =>
        service.record({
          action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
          entity: "user",
          actorEmail: "ana@example.com",
        }),
      );
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("ALERTA"),
        expect.stringContaining('"failures":5'),
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("best-effort: si la bitácora falla, record no lanza pero lo loguea", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { service } = makeService({
        create: vi.fn().mockRejectedValue(new Error("db caída")),
      });
      await expect(service.record({ action: "x.y", entity: "z" })).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[audit]"),
        expect.any(Error),
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
