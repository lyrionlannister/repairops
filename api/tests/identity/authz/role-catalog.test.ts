import { describe, expect, it } from "vitest";
import {
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  ROLE_PERMISSIONS,
  SYSTEM_ROLE_KEYS,
  SYSTEM_ROLE_SEED,
  TENANT_PERMISSIONS,
} from "../../../src/identity/authz/permissions.js";

// El catálogo es la única fuente de verdad para el editor de roles
// (GET /roles/permissions): si un permiso falta en el catálogo o en sus
// etiquetas, el front no puede mostrarlo ni guardarlo.
describe("catálogo de roles por tenant", () => {
  it("roles.read y roles.manage existen y solo los tiene el owner", () => {
    expect(TENANT_PERMISSIONS).toContain("roles.read");
    expect(TENANT_PERMISSIONS).toContain("roles.manage");
    expect(ROLE_PERMISSIONS.owner).toContain("roles.read");
    expect(ROLE_PERMISSIONS.owner).toContain("roles.manage");
    for (const role of ["cashier", "technician", "employee"] as const) {
      expect(ROLE_PERMISSIONS[role]).not.toContain("roles.read");
      expect(ROLE_PERMISSIONS[role]).not.toContain("roles.manage");
    }
  });

  it("el owner siembra los 59 permisos del taller (57 + roles.read/manage)", () => {
    expect(ROLE_PERMISSIONS.owner).toHaveLength(TENANT_PERMISSIONS.length);
    expect([...ROLE_PERMISSIONS.owner].sort()).toEqual([...TENANT_PERMISSIONS].sort());
  });

  it("cada permiso del catálogo tiene etiqueta y cada etiqueta cubre un permiso", () => {
    const labels = Object.keys(PERMISSION_LABELS);
    expect([...labels].sort()).toEqual([...TENANT_PERMISSIONS].sort());
  });

  it("los grupos cubren todos los permisos del catálogo, sin repetidos", () => {
    const grouped = PERMISSION_GROUPS.flatMap((group) => group.permissions);
    expect([...new Set(grouped)].sort()).toEqual([...TENANT_PERMISSIONS].sort());
  });

  it("la semilla de roles del sistema es exactamente owner/cashier/technician/employee", () => {
    expect(Object.keys(SYSTEM_ROLE_SEED).sort()).toEqual([...SYSTEM_ROLE_KEYS].sort());
    for (const key of SYSTEM_ROLE_KEYS) {
      const seed = SYSTEM_ROLE_SEED[key];
      expect(seed.slug).toBe(key);
      expect(seed.name.trim().length).toBeGreaterThan(0);
    }
  });
});
