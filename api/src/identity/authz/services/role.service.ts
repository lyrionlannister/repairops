import { singleton } from "tsyringe";
import { RoleDao } from "../daos/role.dao.js";
import { UserRoleDao } from "../../auth/daos/user-role.dao.js";
import { SubscriptionDao } from "../../../app_platform/billing/daos/subscription.dao.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { PlanLimitReachedError } from "../../../app_platform/billing/errors/plan-limit-reached.error.js";
import { getRequestActor } from "../../../core/tenancy/tenant-context.js";
import {
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  ROLE_PERMISSIONS,
  SYSTEM_ROLE_KEYS,
  SYSTEM_ROLE_SEED,
  TENANT_PERMISSIONS,
  type PermissionGroup,
  type SystemRoleKey,
  type TenantPermission,
} from "../permissions.js";
import type { Role } from "../entities/role.entity.js";

export interface RoleDto {
  publicId: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  systemKey: SystemRoleKey | null;
  permissions: TenantPermission[];
  userCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PermissionCatalogEntry {
  permission: TenantPermission;
  label: string;
}

export interface PermissionCatalogGroup {
  key: string;
  label: string;
  permissions: PermissionCatalogEntry[];
}

// Slug de un rol dentro del tenant: minúsculas, sin tildes, palabras con
// guiones. Es el identificador estable que se ve en la UI; el publicId es
// lo que viaja en la API.
export const slugifyRoleName = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export const isOwnerRole = (role: Role): boolean => role.systemKey === "owner";

// Union de permisos que otorgan unos roles (para el techo de delegacion).
export const permissionsOfRoles = (roles: readonly Role[]): Set<string> =>
  new Set(roles.flatMap((role) => (role.rolePermissions ?? []).map((row) => row.permission)));

const toDto = (role: Role, userCount: number): RoleDto => ({
  publicId: role.publicId,
  name: role.name,
  slug: role.slug,
  description: role.description,
  isSystem: role.isSystem,
  systemKey: role.systemKey,
  permissions: (role.rolePermissions ?? []).map((row) => row.permission),
  userCount,
  createdAt: role.createdAt,
  updatedAt: role.updatedAt,
});

@singleton()
export class RoleService {
  constructor(
    private roleDao: RoleDao,
    private userRoleDao: UserRoleDao,
    private subscriptionDao: SubscriptionDao,
    private auditLogService: AuditLogService,
  ) {}

  // Siembra los 4 roles del sistema si el tenant aún no los tiene (registro
  // de taller nuevo). Idempotente: si ya existen, los devuelve sin tocarlos.
  async seedSystemRoles(createdById: string | null): Promise<Record<SystemRoleKey, Role>> {
    const existing = await this.roleDao.findAllWithPermissions();
    const result = {} as Record<SystemRoleKey, Role>;
    for (const key of SYSTEM_ROLE_KEYS) {
      const found = existing.find((role) => role.systemKey === key);
      if (found) {
        result[key] = found;
        continue;
      }
      const seed = SYSTEM_ROLE_SEED[key];
      result[key] = await this.roleDao.createWithPermissions(
        {
          name: seed.name,
          slug: seed.slug,
          description: seed.description,
          isSystem: true,
          systemKey: key,
          createdBy: createdById,
        },
        ROLE_PERMISSIONS[key],
      );
    }
    return result;
  }

  async listRoles(): Promise<RoleDto[]> {
    const roles = await this.roleDao.findAllWithPermissions();
    const counts = await Promise.all(
      roles.map((role) => this.userRoleDao.countUsersByRole(role.id)),
    );
    return roles.map((role, index) => toDto(role, counts[index] ?? 0));
  }

  listPermissions(): PermissionCatalogGroup[] {
    return PERMISSION_GROUPS.map((group: PermissionGroup) => ({
      key: group.key,
      label: group.label,
      permissions: group.permissions.map((permission) => ({
        permission,
        label: PERMISSION_LABELS[permission],
      })),
    }));
  }

  // Recibe el id interno: resolvePublicIdParam("roles") ya tradujo el publicId de la ruta.
  async getRole(id: string): Promise<Role> {
    const role = await this.roleDao.findWithPermissions(id);
    if (!role) throw new BusinessError("Rol no encontrado", 404);
    return role;
  }

  async getRolesOfUser(userId: string): Promise<Role[]> {
    const publicIds = await this.userRoleDao.findRolePublicIdsOf(userId);
    return this.roleDao.findByPublicIds(publicIds);
  }

  // Resuelve los publicIds que manda el front a roles del tenant, con las
  // reglas de combinación: al menos uno, todos existen, el owner va solo.
  async resolveRoles(publicIds: readonly string[] | undefined): Promise<Role[]> {
    const unique = [...new Set(publicIds ?? [])];
    if (unique.length === 0) throw new BusinessError("Elige al menos un rol");
    const roles = await this.roleDao.findByPublicIds(unique);
    if (roles.length !== unique.length) {
      throw new BusinessError("Algún rol no existe en este negocio");
    }
    if (roles.some(isOwnerRole) && roles.length > 1) {
      throw new BusinessError("El administrador no se combina con otros roles");
    }
    return roles;
  }

  async createRole(input: {
    name: string;
    description?: string | null;
    permissions: readonly TenantPermission[];
  }): Promise<RoleDto> {
    const name = input.name.trim();
    if (!name) throw new BusinessError("El nombre del rol es obligatorio");
    const slug = slugifyRoleName(name);
    if (!slug) throw new BusinessError("El nombre del rol no es válido");
    this.validatePermissions(input.permissions);
    await this.assertActorCanDelegatePermissions(input.permissions, {
      entity: "role",
      details: { name, permissions: input.permissions },
    });
    if (await this.roleDao.findBySlug(slug)) {
      throw new BusinessError("Ya existe un rol con ese nombre", 409);
    }
    await this.assertRoleCapacity();
    const role = await this.roleDao.createWithPermissions(
      {
        name,
        slug,
        description: input.description?.trim() ? input.description.trim() : null,
        isSystem: false,
        systemKey: null,
        createdBy: getRequestActor()?.userId ?? null,
      },
      input.permissions,
    );
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_ROLE_CREATED,
      entity: "role",
      entityId: role.publicId,
      details: { name, permissions: input.permissions },
    });
    return toDto(role, 0);
  }

  async updateRole(
    id: string,
    input: {
      name?: string;
      description?: string | null;
      permissions?: readonly TenantPermission[];
    },
  ): Promise<RoleDto> {
    const role = await this.getRole(id);
    if (isOwnerRole(role)) {
      // El rol Administrador es inmutable: siempre los 57+2 permisos, no se
      // borra ni se le quitan permisos ni se renombra su clave. Solo se le
      // puede cambiar la descripción.
      if (input.name !== undefined || input.permissions !== undefined) {
        throw new BusinessError("El rol Administrador no se puede modificar");
      }
    }
    const patch: Partial<Pick<Role, "name" | "slug" | "description">> = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new BusinessError("El nombre del rol es obligatorio");
      const slug = slugifyRoleName(name);
      if (!slug) throw new BusinessError("El nombre del rol no es válido");
      const clash = await this.roleDao.findBySlug(slug);
      if (clash && clash.id !== role.id) {
        throw new BusinessError("Ya existe un rol con ese nombre", 409);
      }
      patch.name = name;
      patch.slug = slug;
    }
    if (input.description !== undefined) {
      patch.description = input.description?.trim() ? input.description.trim() : null;
    }
    let permissions: readonly TenantPermission[] | null = null;
    if (input.permissions !== undefined) {
      this.validatePermissions(input.permissions);
      await this.assertActorCanDelegatePermissions(input.permissions, {
        entity: "role",
        entityId: role.publicId,
        details: { name: role.name, permissions: input.permissions },
      });
      permissions = input.permissions;
    }
    const updated = await this.roleDao.updateWithPermissions(role, patch, permissions);
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_ROLE_UPDATED,
      entity: "role",
      entityId: role.publicId,
      details: {
        name: updated.name,
        permissions: updated.rolePermissions?.map((row) => row.permission),
      },
    });
    return toDto(updated, await this.userRoleDao.countUsersByRole(role.id));
  }

  async deleteRole(id: string): Promise<void> {
    const role = await this.getRole(id);
    if (isOwnerRole(role)) {
      throw new BusinessError("El rol Administrador no se puede eliminar");
    }
    const userCount = await this.userRoleDao.countUsersByRole(role.id);
    if (userCount > 0) {
      throw new BusinessError(
        `Este rol tiene ${userCount} usuario(s) asignado(s). Quítales el rol antes de eliminarlo.`,
        409,
      );
    }
    await this.roleDao.delete(role.id);
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_ROLE_DELETED,
      entity: "role",
      entityId: role.publicId,
      details: { name: role.name },
    });
  }

  // Techo de delegacion (OWASP A3): nadie otorga permisos que no tiene.
  // Sin actor es un proceso de sistema (seed/bootstrap/jobs) y no aplica;
  // el owner tiene todo el ambito del tenant. El admin de plataforma NO
  // salta el techo: su ambito es platform.*, no el taller. El intento
  // denegado queda en auditoria antes de lanzar el 403.
  async assertActorCanDelegatePermissions(
    permissions: Iterable<string>,
    audit: {
      entity: string;
      entityId?: string | null;
      details: Record<string, unknown>;
    },
  ): Promise<void> {
    const actor = getRequestActor();
    if (!actor || actor.isOwner) return;
    const missing = [...new Set(permissions)].filter(
      (permission) => !actor.permissions.has(permission),
    );
    if (missing.length === 0) return;
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_PERMISSION_DELEGATION_DENIED,
      entity: audit.entity,
      entityId: audit.entityId ?? null,
      details: { ...audit.details, missingPermissions: missing },
    });
    throw new BusinessError("No puedes otorgar permisos que tú no tienes", 403);
  }

  private validatePermissions(permissions: readonly TenantPermission[]): void {
    const catalog = new Set<string>(TENANT_PERMISSIONS);
    for (const permission of permissions) {
      if (!catalog.has(permission)) {
        throw new BusinessError(`Permiso inválido: ${permission}`);
      }
    }
  }

  // Límite parametrizable por plan (plans.max_roles, null = ilimitado). Los
  // 4 roles del sistema no cuentan: el límite es solo para roles propios.
  private async assertRoleCapacity(): Promise<void> {
    const subscription = await this.subscriptionDao.findCurrent();
    const maxRoles = subscription?.plan?.maxRoles ?? null;
    if (maxRoles === null) return;
    const used = await this.roleDao.countCustom();
    if (used >= maxRoles) throw new PlanLimitReachedError("roles", maxRoles, used);
  }
}
