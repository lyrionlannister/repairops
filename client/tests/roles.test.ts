import { describe, expect, it } from "vitest";
import {
  canDeleteRole,
  isOwnerRole,
  togglePermission,
  togglePermissionGroup,
} from "../src/identity/roles/utils/roles";
import { formatRoles, hasOwnerRole, toggleRole } from "../src/identity/users/utils/roles";
import type { TenantRole } from "../src/identity/roles/types/roles";

const role = (partial: Partial<TenantRole>): TenantRole => ({
  publicId: "id",
  name: "Rol",
  slug: "rol",
  description: null,
  isSystem: false,
  systemKey: null,
  permissions: [],
  userCount: 0,
  createdAt: "2026-12-11T00:00:00.000Z",
  updatedAt: "2026-12-11T00:00:00.000Z",
  ...partial,
});

const owner = role({
  publicId: "owner-id",
  name: "Administrador",
  isSystem: true,
  systemKey: "owner",
  userCount: 1,
});
const cashier = role({
  publicId: "cashier-id",
  name: "Cajero",
  isSystem: true,
  systemKey: "cashier",
});
const custom = role({ publicId: "custom-id", name: "Supervisor" });
const catalog = [owner, cashier, custom];

describe("roles del tenant", () => {
  it("el Administrador es inmutable y no se puede eliminar", () => {
    expect(isOwnerRole(owner)).toBe(true);
    expect(canDeleteRole(owner)).toBe(false);
  });

  it("un rol con usuarios no se puede eliminar; sin usuarios sí", () => {
    expect(canDeleteRole({ ...custom, userCount: 2 })).toBe(false);
    expect(canDeleteRole(custom)).toBe(true);
    expect(canDeleteRole(cashier)).toBe(true);
  });

  it("marca y desmarca permisos sin duplicar", () => {
    expect(togglePermission([], "users.read", true)).toEqual(["users.read"]);
    expect(togglePermission(["users.read"], "users.read", true)).toEqual(["users.read"]);
    expect(togglePermission(["users.read"], "users.read", false)).toEqual([]);
  });

  it("marca y desmarca un grupo completo de permisos", () => {
    const group = ["users.read", "users.manage"] as const;
    expect(togglePermissionGroup(["cash.read"], [...group], true).sort()).toEqual([
      "cash.read",
      "users.manage",
      "users.read",
    ]);
    expect(togglePermissionGroup(["cash.read", "users.read"], [...group], false)).toEqual([
      "cash.read",
    ]);
  });
});

describe("asignación de roles a un usuario", () => {
  it("resuelve los nombres desde el catálogo", () => {
    expect(formatRoles(["cashier-id", "custom-id"], catalog)).toBe("Cajero, Supervisor");
    expect(formatRoles([], catalog)).toBe("—");
  });

  it("detecta al Administrador por su publicId", () => {
    expect(hasOwnerRole(["owner-id"], catalog)).toBe(true);
    expect(hasOwnerRole(["cashier-id"], catalog)).toBe(false);
  });

  it("el Administrador va solo y desplaza a los demás", () => {
    expect(toggleRole(["cashier-id"], owner, catalog, true)).toEqual(["owner-id"]);
    expect(toggleRole(["owner-id"], cashier, catalog, true)).toEqual(["cashier-id"]);
    expect(toggleRole(["cashier-id", "custom-id"], custom, catalog, false)).toEqual(["cashier-id"]);
  });
});
