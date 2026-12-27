import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { User } from "./user.entity.js";

// Código de recuperación MFA: un solo uso, guardado solo como hash SHA-256
// (el valor en claro se muestra una vez al enrolar/regenerar). `usedAt`
// marca el consumo; regenerar borra los anteriores.
@Entity("user_mfa_recovery_codes")
@Index("IDX_user_mfa_recovery_codes_user_id", ["userId"])
@Index("IDX_user_mfa_recovery_codes_tenant", ["tenantId", "userId"])
export class UserMfaRecoveryCode extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({
    name: "tenant_id",
    foreignKeyConstraintName: "FK_user_mfa_recovery_codes_tenant",
  })
  tenant?: Tenant;

  @Column({ type: "bigint", nullable: false, name: "user_id" })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id", foreignKeyConstraintName: "FK_user_mfa_recovery_codes_user" })
  user?: User;

  @Column({ type: "varchar", length: 64, nullable: false, name: "code_hash" })
  codeHash!: string;

  @Column({ type: "timestamp", nullable: true, name: "used_at" })
  usedAt!: Date | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
