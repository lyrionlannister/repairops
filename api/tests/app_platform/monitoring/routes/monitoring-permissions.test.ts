import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { requirePlatformPermission } from "../../../../src/identity/authz/require-permission.middleware.js";
import { effectivePermissions } from "../../../../src/identity/authz/permissions.js";
import type { AuthenticatedRequest } from "../../../../src/identity/auth/middlewares/auth.middleware.js";
import type { Response } from "express";

// El monitoreo es SOLO del admin de plataforma: ningún rol de tenant, ni el
// owner con todos los permisos del taller, obtiene platform.monitoring.*.
describe("permisos de monitoreo", () => {
  it("owner de tenant no tiene permisos de monitoreo; platform admin sí", () => {
    const owner = effectivePermissions(["owner"], false);
    expect(owner.has("platform.monitoring.read")).toBe(false);
    expect(owner.has("platform.monitoring.manage")).toBe(false);

    const admin = effectivePermissions(["owner"], true);
    expect(admin.has("platform.monitoring.read")).toBe(true);
    expect(admin.has("platform.monitoring.manage")).toBe(true);
  });

  it("la guarda responde 403 sin el permiso y deja pasar con él", () => {
    const guard = requirePlatformPermission("platform.monitoring.read");
    const run = (permissions: Set<string>) => {
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      const next = vi.fn();
      guard(
        { user: { permissions } } as unknown as AuthenticatedRequest,
        res as unknown as Response,
        next,
      );
      return { res, next };
    };

    const denied = run(effectivePermissions(["owner"], false) as Set<string>);
    expect(denied.res.status).toHaveBeenCalledWith(403);
    expect(denied.next).not.toHaveBeenCalled();

    const allowed = run(effectivePermissions([], true) as Set<string>);
    expect(allowed.next).toHaveBeenCalledOnce();
  });
});
