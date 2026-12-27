import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { USER_ROLES, User, type UserRole } from "./user.entity.js";
import { Role } from "../../authz/entities/role.entity.js";

// Roles activos de un usuario; sus permisos son la unión (ver identity/authz). Que
// tenant_id coincida con el del usuario lo garantiza el service, igual que en user_branches.
// `role` (enum global) se conserva en la base como columna legacy nullable para
// poder revertir la migración; la asignación viva es `roleId`.
@Entity("user_roles")
@Index("IDX_user_roles_role_id", ["roleId"])
@Index("IDX_user_roles_tenant", ["tenantId"])
@Index("UQ_user_roles_user_role_id", ["userId", "roleId"], { unique: true })
export class UserRoleAssignment extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_user_roles_tenant" })
  tenant?: Tenant;

  @Column({ type: "bigint", name: "user_id" })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id", foreignKeyConstraintName: "FK_user_roles_user" })
  user?: User;

  @Column({ type: "bigint", name: "role_id" })
  roleId!: string;

  @ManyToOne(() => Role, { onDelete: "CASCADE" })
  @JoinColumn({ name: "role_id", foreignKeyConstraintName: "FK_user_roles_role" })
  role?: Role;

  // Columna legacy del enum global: la migración de roles por tenant la deja
  // nullable para poder revertir; se dropea en una migración posterior. Se
  // declara para que el schema gate no la vea como deriva.
  @Column({ type: "enum", enum: USER_ROLES, enumName: "user_role", name: "role", nullable: true })
  legacyRole!: UserRole | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
