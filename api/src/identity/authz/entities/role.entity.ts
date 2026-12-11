import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  UpdateDateColumn,
} from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { User } from "../../auth/entities/user.entity.js";
import type { SystemRoleKey } from "../permissions.js";
import { RolePermission } from "./role-permission.entity.js";

// Un rol pertenece a un solo tenant: editarlo solo afecta a ese taller.
// `claveSistema` solo existe en los 4 roles sembrados (owner, cashier,
// technician, employee); los roles creados por el taller la tienen en null.
@Entity("roles")
@Index("IDX_roles_tenant", ["tenantId"])
@Index("UQ_roles_tenant_slug", ["tenantId", "slug"], { unique: true })
export class Role extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_roles_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 60, name: "nombre" })
  name!: string;

  @Column({ type: "varchar", length: 60, name: "slug" })
  slug!: string;

  @Column({ type: "varchar", length: 255, nullable: true, name: "descripcion" })
  description!: string | null;

  @Column({ type: "boolean", default: false, name: "es_sistema" })
  isSystem!: boolean;

  @Column({ type: "varchar", length: 20, nullable: true, name: "clave_sistema" })
  systemKey!: SystemRoleKey | null;

  @Column({ type: "bigint", nullable: true, name: "creado_por" })
  createdBy!: string | null;

  @ManyToOne(() => User, { onDelete: "SET NULL" })
  @JoinColumn({ name: "creado_por", foreignKeyConstraintName: "FK_roles_creado_por" })
  createdByUser?: User;

  @OneToMany(() => RolePermission, (rolePermission) => rolePermission.role)
  rolePermissions?: RolePermission[];

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;

  @UpdateDateColumn({
    name: "fecha_actualizacion",
    default: null,
    onUpdate: "CURRENT_TIMESTAMP",
    nullable: true,
  })
  updatedAt!: Date;
}
