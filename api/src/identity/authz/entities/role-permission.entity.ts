import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import type { TenantPermission } from "../permissions.js";
import { Role } from "./role.entity.js";

// Un permiso asignado a un rol. El permiso en sí es un string del catálogo
// en código (permissions.ts): el taller solo combina permisos existentes,
// nunca crea permisos nuevos.
@Entity("role_permissions")
@Index("IDX_role_permissions_role", ["roleId"])
@Index("UQ_role_permissions_role_permission", ["roleId", "permission"], { unique: true })
export class RolePermission extends BaseEntity {
  @Column({ type: "bigint", name: "role_id" })
  roleId!: string;

  @ManyToOne(() => Role, (role) => role.rolePermissions, { onDelete: "CASCADE" })
  @JoinColumn({ name: "role_id", foreignKeyConstraintName: "FK_role_permissions_role" })
  role?: Role;

  @Column({ type: "varchar", length: 60, name: "permission" })
  permission!: TenantPermission;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
