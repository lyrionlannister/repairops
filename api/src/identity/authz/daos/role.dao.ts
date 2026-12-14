import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { Role } from "../entities/role.entity.js";
import { RolePermission } from "../entities/role-permission.entity.js";
import type { SystemRoleKey, TenantPermission } from "../permissions.js";

export interface CreateRoleInput {
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  systemKey: SystemRoleKey | null;
  createdBy: string | null;
}

@singleton()
export class RoleDao extends TenantScopedDao<Role> {
  constructor(@inject(repositoryToken(Role)) repository: Repository<Role>) {
    super(repository);
  }

  async findByPublicId(publicId: string): Promise<Role | null> {
    return this.scoped("role")
      .leftJoinAndSelect("role.rolePermissions", "rolePermission")
      .andWhere("role.publicId = :publicId", { publicId })
      .getOne();
  }

  async findWithPermissions(id: string): Promise<Role | null> {
    return this.scoped("role")
      .leftJoinAndSelect("role.rolePermissions", "rolePermission")
      .andWhere("role.id = :id", { id })
      .getOne();
  }

  async findBySlug(slug: string): Promise<Role | null> {
    return this.scoped("role").andWhere("role.slug = :slug", { slug }).getOne();
  }

  async findBySystemKey(systemKey: SystemRoleKey): Promise<Role | null> {
    return this.scoped("role")
      .andWhere("role.systemKey = :systemKey", { systemKey })
      .getOne();
  }

  async findByPublicIds(publicIds: readonly string[]): Promise<Role[]> {
    if (publicIds.length === 0) return [];
    return this.scoped("role")
      .leftJoinAndSelect("role.rolePermissions", "rolePermission")
      .andWhere("role.publicId IN (:...publicIds)", { publicIds: [...publicIds] })
      .getMany();
  }

  async findAllWithPermissions(): Promise<Role[]> {
    return this.scoped("role")
      .leftJoinAndSelect("role.rolePermissions", "rolePermission")
      .orderBy("role.isSystem", "DESC")
      .addOrderBy("role.name", "ASC")
      .getMany();
  }

  async countCustom(): Promise<number> {
    return this.scoped("role").andWhere("role.isSystem = false").getCount();
  }

  async createWithPermissions(
    input: CreateRoleInput,
    permissions: readonly TenantPermission[],
  ): Promise<Role> {
    return runInTransaction(async () => {
      const role = await this.create({
        tenantId: this.currentTenantId(),
        name: input.name,
        slug: input.slug,
        description: input.description,
        isSystem: input.isSystem,
        systemKey: input.systemKey,
        createdBy: input.createdBy,
      });
      await this.replacePermissions(role.id, permissions);
      const created = await this.findByPublicId(role.publicId);
      if (!created) throw new Error("No se pudo crear el rol");
      return created;
    });
  }

  async replacePermissions(
    roleId: string,
    permissions: readonly TenantPermission[],
  ): Promise<void> {
    const manager = this.repository.manager;
    await manager.delete(RolePermission, { roleId });
    for (const permission of [...new Set(permissions)]) {
      await manager.insert(RolePermission, { roleId, permission });
    }
  }

  async updateWithPermissions(
    role: Role,
    patch: Partial<Pick<Role, "name" | "slug" | "description">>,
    permissions: readonly TenantPermission[] | null,
  ): Promise<Role> {
    return runInTransaction(async () => {
      const updated = await this.update(role.id, patch);
      if (!updated) throw new Error("No se pudo actualizar el rol");
      if (permissions !== null) await this.replacePermissions(role.id, permissions);
      const reloaded = await this.findByPublicId(role.publicId);
      if (!reloaded) throw new Error("No se pudo actualizar el rol");
      return reloaded;
    });
  }
}
