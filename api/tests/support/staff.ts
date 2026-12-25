import { signJwt } from "../../src/identity/auth/jwt-secret.js";
import type { UserRole } from "../../src/identity/auth/entities/user.entity.js";
import {
  ROLE_PERMISSIONS,
  SYSTEM_ROLE_KEYS,
  SYSTEM_ROLE_SEED,
} from "../../src/identity/authz/permissions.js";

type Queryable = { query(sql: string, params?: unknown[]): Promise<any> };

// Siembra los 4 roles del sistema de un tenant fixture con sus permisos, igual
// que la migración/registro en producción. Devuelve id y publicId por clave.
export async function ensureSystemRoles(
  ds: Queryable,
  tenantId: string,
): Promise<Record<string, { id: string; publicId: string }>> {
  const result: Record<string, { id: string; publicId: string }> = {};
  for (const key of SYSTEM_ROLE_KEYS) {
    const seed = SYSTEM_ROLE_SEED[key];
    const [{ id, publicId }] = await ds.query(
      `INSERT INTO roles (tenant_id, nombre, slug, descripcion, es_sistema, clave_sistema)
       VALUES ($1, $2, $3, $4, true, $5)
       ON CONFLICT (tenant_id, slug) DO UPDATE SET nombre = EXCLUDED.nombre
       RETURNING id::text AS id, public_id::text AS "publicId"`,
      [tenantId, seed.name, seed.slug, seed.description, key],
    );
    result[key] = { id, publicId };
    await ds.query(
      `INSERT INTO role_permissions (role_id, permission)
       SELECT $1, unnest($2::text[]) ON CONFLICT (role_id, permission) DO NOTHING`,
      [id, [...ROLE_PERMISSIONS[key]]],
    );
  }
  return result;
}

// Para pruebas de rutas: crea (bajo un tenant fixture) una sucursal real y un usuario por rol
// (cada uno con ese único rol en user_roles).
// El personal queda asignado a esa sucursal como principal; el owner no necesita asignación.
// Devuelve la sucursal y un token JWT por rol.
export async function setupStaff(
  ds: Queryable,
  tenantId: string,
  roles: UserRole[],
): Promise<{
  branchId: string;
  branchPublicId: string;
  tokens: Record<string, string>;
  userIds: Record<string, string>;
  userPublicIds: Record<string, string>;
  rolePublicIds: Record<string, string>;
}> {
  await ds.query(
    `INSERT INTO tenants (id, nombre, country, billing_provider, currency) VALUES ($1, 'test-fixture', 'MX', 'stripe', 'MXN') ON CONFLICT (id) DO NOTHING`,
    [tenantId],
  );
  const [{ publicId: tenantPublicId }] = await ds.query(
    `SELECT public_id::text AS "publicId" FROM tenants WHERE id = $1`,
    [tenantId],
  );
  const systemRoles = await ensureSystemRoles(ds, tenantId);
  const [{ id: branchId, publicId: branchPublicId }] = await ds.query(
    `INSERT INTO branches (tenant_id, nombre) VALUES ($1, 'Sucursal de prueba')
     RETURNING id::text AS id, public_id::text AS "publicId"`,
    [tenantId],
  );

  const tokens: Record<string, string> = {};
  const userIds: Record<string, string> = {};
  const userPublicIds: Record<string, string> = {};
  for (const role of roles) {
    // email_verificado_en ya seteado: estos fixtures prueban permisos/
    // suscripción, no el flujo de verificación (ver tenant.middleware.ts).
    const [{ id, publicId }] = await ds.query(
      `INSERT INTO usuarios (tenant_id, nombre, apellido, email, contrasena, email_verificado_en)
       VALUES ($1, 'Test', $2, $3, 'x', CURRENT_TIMESTAMP) RETURNING id::text AS id, public_id::text AS "publicId"`,
      [tenantId, role, `${role}.${tenantId}@test.local`],
    );
    await ds.query(
      `INSERT INTO user_roles (tenant_id, user_id, role, role_id) VALUES ($1, $2, $3, $4)`,
      [tenantId, id, role, systemRoles[role].id],
    );
    if (role !== "owner") {
      await ds.query(
        `INSERT INTO user_branches (tenant_id, user_id, branch_id, is_primary) VALUES ($1, $2, $3, true)`,
        [tenantId, id, branchId],
      );
    }
    userIds[role] = id;
    userPublicIds[role] = publicId;
    tokens[role] = signJwt(
      { id: publicId, email: `${role}@x.com`, tenantId: tenantPublicId },
      "15m",
    );
  }
  return {
    branchId,
    branchPublicId,
    tokens,
    userIds,
    userPublicIds,
    rolePublicIds: Object.fromEntries(
      Object.entries(systemRoles).map(([key, role]) => [key, role.publicId]),
    ),
  };
}
