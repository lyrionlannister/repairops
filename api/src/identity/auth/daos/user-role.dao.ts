import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { UserRoleAssignment } from "../entities/user-role.entity.js";
import { Role } from "../../authz/entities/role.entity.js";

// Roles activos de un usuario: sus permisos son la unión (ver identity/authz). Que
// tenant_id coincida con el del usuario lo garantiza el service, igual que en user_branches.
// La columna `role` (enum global) se conserva en la base como legacy nullable
// para poder revertir la migración; la asignación viva es `role_id`.
@singleton()
export class UserRoleDao extends TenantScopedDao<UserRoleAssignment> {
  constructor(@inject(repositoryToken(UserRoleAssignment)) repository: Repository<UserRoleAssignment>) {
    super(repository);
  }

  // Roles del usuario (entidades de roles del tenant, con sus permisos).
  async findRolesOf(userId: string): Promise<Role[]> {
    const assignments = await this.scoped("assignment")
      .leftJoinAndSelect("assignment.role", "role")
      .leftJoinAndSelect("role.rolePermissions", "rolePermission")
      .andWhere("assignment.userId = :userId", { userId })
      .orderBy("role.name", "ASC")
      .getMany();
    return assignments
      .map((assignment) => assignment.role)
      .filter((role): role is Role => role !== undefined);
  }

  // PublicIds de los roles de un usuario, para el front y para toSessionUser.
  async findRolePublicIdsOf(userId: string): Promise<string[]> {
    const assignments = await this.scoped("assignment")
      .leftJoinAndSelect("assignment.role", "role")
      .andWhere("assignment.userId = :userId", { userId })
      .getMany();
    return assignments
      .map((assignment) => assignment.role?.publicId)
      .filter((publicId): publicId is string => publicId !== undefined);
  }

  // Roles activos de cada usuario del negocio. Key: id interno del usuario.
  async findAllOfTenant(): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    for (const assignment of await this.scoped("assignment").leftJoinAndSelect("assignment.role", "role").getMany()) {
      const publicId = assignment.role?.publicId;
      if (!publicId) continue;
      result.set(String(assignment.userId), [
        ...(result.get(String(assignment.userId)) ?? []),
        publicId,
      ]);
    }
    return result;
  }

  // Claves de sistema de los roles de cada usuario (roles propios no aportan
  // clave). Key: id interno del usuario. Para filtros por rol fijo del
  // sistema, p. ej. técnicos asignables a una nota.
  async findSystemRoleKeysOfTenant(): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    for (const assignment of await this.scoped("assignment")
      .leftJoinAndSelect("assignment.role", "role")
      .getMany()) {
      const systemKey = assignment.role?.systemKey;
      if (!systemKey) continue;
      result.set(String(assignment.userId), [
        ...(result.get(String(assignment.userId)) ?? []),
        systemKey,
      ]);
    }
    return result;
  }

  async findUsersOfRole(roleId: string): Promise<string[]> {
    const assignments = await this.scoped("assignment")
      .andWhere("assignment.roleId = :roleId", { roleId })
      .getMany();
    return assignments.map((assignment) => assignment.userId);
  }

  // OJO: cuenta solo si user_roles tiene ese role_id. Un rol owner que
  // todavía no se migró (role_id vacío) no cuenta.
  async countActiveOwners(exceptUserId?: string): Promise<number> {
    const query = this.scoped("assignment")
      .innerJoin("assignment.user", "user", "user.isActive = true")
      .innerJoin("assignment.role", "role", "role.systemKey = 'owner'");
    if (exceptUserId) query.andWhere("assignment.userId <> :exceptUserId", { exceptUserId });
    return query.getCount();
  }

  async countUsersByRole(roleId: string): Promise<number> {
    return this.scoped("assignment")
      .andWhere("assignment.roleId = :roleId", { roleId })
      .getCount();
  }

  async replaceForUser(userId: string, roleIds: readonly string[]): Promise<void> {
    const tenantId = this.currentTenantId();
    await this.repository.manager.transaction(async (manager) => {
      await manager.delete(UserRoleAssignment, { tenantId, userId });
      for (const roleId of roleIds) {
        await manager.insert(UserRoleAssignment, { tenantId, userId, roleId });
      }
    });
  }
}
