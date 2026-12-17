import { describe, expect, it, vi, beforeEach } from "vitest";
import { BusinessError } from "../../../src/core/http/business-error.js";
import { PlanLimitReachedError } from "../../../src/app_platform/billing/errors/plan-limit-reached.error.js";
import {
  RoleService,
  isOwnerRole,
  slugifyRoleName,
} from "../../../src/identity/authz/services/role.service.js";
import { ROLE_PERMISSIONS, TENANT_PERMISSIONS } from "../../../src/identity/authz/permissions.js";
import {
  runWithTenant,
  type RequestActor,
} from "../../../src/core/tenancy/tenant-context.js";
import type { Role } from "../../../src/identity/authz/entities/role.entity.js";

const asRole = (partial: Partial<Role>): Role =>
  ({
    id: "1",
    publicId: "00000000-0000-0000-0000-000000000001",
    tenantId: "1",
    name: "Rol",
    slug: "rol",
    description: null,
    isSystem: false,
    systemKey: null,
    createdBy: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    rolePermissions: [],
    ...partial,
  });

const ownerRole = (): Role =>
  asRole({
    id: "owner-id",
    publicId: "00000000-0000-0000-0000-000000000010",
    name: "Administrador",
    slug: "owner",
    isSystem: true,
    systemKey: "owner",
    rolePermissions: ROLE_PERMISSIONS.owner.map((permission) => ({
      roleId: "owner-id",
      permission,
    })),
  });

const customRole = (): Role =>
  asRole({
    id: "custom-id",
    publicId: "00000000-0000-0000-0000-000000000020",
    name: "Encargado",
    slug: "encargado",
    rolePermissions: [{ roleId: "custom-id", permission: "customers.read" }] as Role["rolePermissions"],
  });

const mocks = () => {
  const roleDao = {
    findWithPermissions: vi.fn(),
    findBySlug: vi.fn(),
    findBySystemKey: vi.fn(),
    findByPublicIds: vi.fn(),
    findAllWithPermissions: vi.fn(),
    countCustom: vi.fn(),
    createWithPermissions: vi.fn(),
    replacePermissions: vi.fn(),
    updateWithPermissions: vi.fn(),
    delete: vi.fn(),
  };
  const userRoleDao = {
    findRolesOf: vi.fn(),
    findRolePublicIdsOf: vi.fn(),
    findAllOfTenant: vi.fn(),
    findUsersOfRole: vi.fn(),
    countActiveOwners: vi.fn(),
    countUsersByRole: vi.fn(),
    replaceForUser: vi.fn(),
  };
  const subscriptionDao = { findCurrent: vi.fn() };
  const auditLogService = { recordForCurrentActor: vi.fn().mockResolvedValue(undefined) };
  const service = new RoleService(
    roleDao as never,
    userRoleDao as never,
    subscriptionDao as never,
    auditLogService as never,
  );
  return { roleDao, userRoleDao, subscriptionDao, auditLogService, service };
};

describe("slugifyRoleName", () => {
  it("quita tildes, baja a minúsculas y usa guiones", () => {
    expect(slugifyRoleName("Encargado de Caja")).toBe("encargado-de-caja");
    expect(slugifyRoleName("Técnico / Reparación")).toBe("tecnico-reparacion");
    expect(slugifyRoleName("  Cajero  ")).toBe("cajero");
  });
});

describe("RoleService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("seedSystemRoles siembra los 4 roles del sistema con sus permisos en código", async () => {
    const { roleDao, service } = mocks();
    roleDao.findAllWithPermissions.mockResolvedValue([]);
    roleDao.createWithPermissions.mockImplementation(
      async (input: { slug: string; systemKey: string }) =>
        asRole({ id: `id-${input.slug}`, slug: input.slug, systemKey: input.systemKey as Role["systemKey"] }),
    );
    const roles = await service.seedSystemRoles("owner-user-id");
    expect(Object.keys(roles).sort()).toEqual(["cashier", "employee", "owner", "technician"]);
    expect(roleDao.createWithPermissions).toHaveBeenCalledTimes(4);
    const ownerCall = roleDao.createWithPermissions.mock.calls.find(
      (call) => call[0].systemKey === "owner",
    );
    expect(ownerCall?.[1]).toEqual(ROLE_PERMISSIONS.owner);
  });

  it("seedSystemRoles no vuelve a sembrar si el tenant ya tiene los 4", async () => {
    const { roleDao, service } = mocks();
    roleDao.findAllWithPermissions.mockResolvedValue([
      ownerRole(),
      asRole({ slug: "cashier", systemKey: "cashier", isSystem: true }),
      asRole({ slug: "technician", systemKey: "technician", isSystem: true }),
      asRole({ slug: "employee", systemKey: "employee", isSystem: true }),
    ]);
    const roles = await service.seedSystemRoles(null);
    expect(roleDao.createWithPermissions).not.toHaveBeenCalled();
    expect(roles.owner.slug).toBe("owner");
  });

  it("createRole rechaza un nombre que ya existe en el tenant (409)", async () => {
    const { roleDao, subscriptionDao, service } = mocks();
    roleDao.findBySlug.mockResolvedValue(customRole());
    subscriptionDao.findCurrent.mockResolvedValue(null);
    try {
      await service.createRole({ name: "Encargado", permissions: ["customers.read"] });
      expect.unreachable("debió rechazar el nombre duplicado");
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessError);
      expect((error as BusinessError).status).toBe(409);
    }
  });

  it("createRole rechaza un permiso que no está en el catálogo", async () => {
    const { roleDao, subscriptionDao, service } = mocks();
    roleDao.findBySlug.mockResolvedValue(null);
    subscriptionDao.findCurrent.mockResolvedValue(null);
    await expect(
      service.createRole({ name: "Nuevo", permissions: ["inventado.permiso" as never] }),
    ).rejects.toThrow("Permiso inválido");
  });

  it("createRole respeta el límite de roles del plan", async () => {
    const { roleDao, subscriptionDao, service } = mocks();
    roleDao.findBySlug.mockResolvedValue(null);
    roleDao.countCustom.mockResolvedValue(2);
    subscriptionDao.findCurrent.mockResolvedValue({ plan: { maxRoles: 2 } });
    await expect(
      service.createRole({ name: "Nuevo", permissions: [] }),
    ).rejects.toBeInstanceOf(PlanLimitReachedError);
  });

  it("createRole sin límite en el plan (maxRoles null) crea el rol", async () => {
    const { roleDao, subscriptionDao, service } = mocks();
    roleDao.findBySlug.mockResolvedValue(null);
    subscriptionDao.findCurrent.mockResolvedValue({ plan: { maxRoles: null } });
    roleDao.createWithPermissions.mockResolvedValue(customRole());
    const created = await service.createRole({ name: "Encargado", permissions: ["customers.read"] });
    expect(created.slug).toBe("encargado");
    expect(created.userCount).toBe(0);
  });

  it("updateRole rechaza cambiarle el nombre o los permisos al owner", async () => {
    const { roleDao, service } = mocks();
    roleDao.findWithPermissions.mockResolvedValue(ownerRole());
    await expect(
      service.updateRole(ownerRole().id, { name: "Jefe" }),
    ).rejects.toThrow("El rol Administrador no se puede modificar");
    await expect(
      service.updateRole(ownerRole().id, { permissions: ["customers.read"] }),
    ).rejects.toThrow("El rol Administrador no se puede modificar");
    expect(roleDao.updateWithPermissions).not.toHaveBeenCalled();
  });

  it("updateRole sí permite cambiarle la descripción al owner", async () => {
    const { roleDao, userRoleDao, service } = mocks();
    const owner = ownerRole();
    roleDao.findWithPermissions.mockResolvedValue(owner);
    roleDao.updateWithPermissions.mockResolvedValue({ ...owner, description: "Dueño del taller" });
    userRoleDao.countUsersByRole.mockResolvedValue(1);
    const updated = await service.updateRole(owner.id, { description: "Dueño del taller" });
    expect(updated.description).toBe("Dueño del taller");
  });

  it("deleteRole rechaza borrar el owner y borrar un rol con usuarios (409)", async () => {
    const { roleDao, userRoleDao, service } = mocks();
    roleDao.findWithPermissions.mockResolvedValue(ownerRole());
    await expect(service.deleteRole(ownerRole().id)).rejects.toThrow(
      "El rol Administrador no se puede eliminar",
    );
    const role = customRole();
    roleDao.findWithPermissions.mockResolvedValue(role);
    userRoleDao.countUsersByRole.mockResolvedValue(2);
    try {
      await service.deleteRole(role.id);
      expect.unreachable("debió rechazar el borrado con usuarios");
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessError);
      expect((error as BusinessError).status).toBe(409);
    }
    expect(roleDao.delete).not.toHaveBeenCalled();
  });

  it("deleteRole borra un rol del sistema sin usuarios", async () => {
    const { roleDao, userRoleDao, service } = mocks();
    const role = asRole({ slug: "cashier", systemKey: "cashier", isSystem: true });
    roleDao.findWithPermissions.mockResolvedValue(role);
    userRoleDao.countUsersByRole.mockResolvedValue(0);
    await service.deleteRole(role.id);
    expect(roleDao.delete).toHaveBeenCalledWith(role.id);
  });

  it("resolveRoles exige al menos un rol, todos del tenant, y owner solo", async () => {
    const { roleDao, service } = mocks();
    await expect(service.resolveRoles([])).rejects.toThrow("Elige al menos un rol");
    const cashier = asRole({ slug: "cashier", systemKey: "cashier" });
    roleDao.findByPublicIds.mockResolvedValue([cashier]);
    await expect(service.resolveRoles([cashier.publicId, "otro-id"])).rejects.toThrow(
      "Algún rol no existe en este negocio",
    );
    roleDao.findByPublicIds.mockResolvedValue([ownerRole(), cashier]);
    await expect(
      service.resolveRoles([ownerRole().publicId, cashier.publicId]),
    ).rejects.toThrow("El administrador no se combina con otros roles");
    roleDao.findByPublicIds.mockResolvedValue([cashier]);
    const resolved = await service.resolveRoles([cashier.publicId]);
    expect(resolved).toHaveLength(1);
  });

  // Techo de delegacion (OWASP A3): quien solo tiene roles.manage no puede
  // crear/editar un rol con permisos que el no tiene, y el intento queda
  // auditado. El owner si puede con todo su ambito.
  const actorWith = (permissions: string[], isOwner = false): RequestActor => ({
    userId: "actor-1",
    roles: [],
    permissions: new Set(permissions),
    isOwner,
    isPlatformAdmin: false,
  });
  const asActor = <T>(actor: RequestActor, fn: () => Promise<T>) =>
    runWithTenant("1", fn, null, actor);

  it("createRole rechaza delegar un permiso que el actor no tiene (403 + auditoria)", async () => {
    const { roleDao, auditLogService, service } = mocks();
    const delegate = actorWith(["roles.manage", "customers.read"]);
    await expect(
      asActor(delegate, () =>
        service.createRole({ name: "Escalado", permissions: ["users.manage"] }),
      ),
    ).rejects.toThrow("No puedes otorgar permisos que tú no tienes");
    expect(roleDao.createWithPermissions).not.toHaveBeenCalled();
    expect(auditLogService.recordForCurrentActor).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth.permission_delegation_denied",
        details: expect.objectContaining({ missingPermissions: ["users.manage"] }),
      }),
    );
  });

  it("updateRole rechaza agregarle al rol un permiso que el actor no tiene", async () => {
    const { roleDao, service } = mocks();
    roleDao.findWithPermissions.mockResolvedValue(customRole());
    const delegate = actorWith(["roles.manage", "customers.read"]);
    await expect(
      asActor(delegate, () =>
        service.updateRole(customRole().id, {
          permissions: ["customers.read", "users.manage"],
        }),
      ),
    ).rejects.toThrow("No puedes otorgar permisos que tú no tienes");
    expect(roleDao.updateWithPermissions).not.toHaveBeenCalled();
  });

  it("un delegado si crea un rol con un subconjunto de sus permisos, y el owner con cualquiera", async () => {
    const { roleDao, subscriptionDao, service } = mocks();
    roleDao.findBySlug.mockResolvedValue(null);
    subscriptionDao.findCurrent.mockResolvedValue(null);
    roleDao.createWithPermissions.mockResolvedValue(customRole());
    const delegate = actorWith(["roles.manage", "customers.read"]);
    const created = await asActor(delegate, () =>
      service.createRole({ name: "Encargado", permissions: ["customers.read"] }),
    );
    expect(created.slug).toBe("encargado");
    const owner = actorWith([...TENANT_PERMISSIONS], true);
    await asActor(owner, () =>
      service.createRole({ name: "Total", permissions: ["users.manage", "roles.manage"] }),
    );
    expect(roleDao.createWithPermissions).toHaveBeenCalledTimes(2);
  });

  it("isOwnerRole solo es true para el rol owner del tenant", () => {
    expect(isOwnerRole(ownerRole())).toBe(true);
    expect(isOwnerRole(customRole())).toBe(false);
    expect(isOwnerRole(asRole({ slug: "cashier", systemKey: "cashier" }))).toBe(false);
  });
});
