import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  UpdateDateColumn,
} from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { User } from "./user.entity.js";
import { encryptedColumn } from "../../../core/security/encrypted-column.transformer.js";

// Segundo factor TOTP de un usuario (OWASP A4). Tabla aparte de `usuarios`
// a propósito: el secreto nunca debe salir en las respuestas que esparcen la
// fila del usuario (PublicUser) -- esta entidad solo la lee MfaService.
// El secreto se guarda cifrado con el mismo transformer AES-256-GCM de los
// tokens de WhatsApp; `pendingSecret` es el secreto de un enrolamiento aún
// sin confirmar con código (no habilita nada hasta confirmarse).
@Entity("user_mfa")
@Index("IDX_user_mfa_tenant", ["tenantId", "userId"])
export class UserMfa extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_user_mfa_tenant" })
  tenant?: Tenant;

  @Column({ type: "bigint", nullable: false, unique: true, name: "user_id" })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id", foreignKeyConstraintName: "FK_user_mfa_user" })
  user?: User;

  @Column({
    type: "text",
    nullable: true,
    name: "secret_encrypted",
    transformer: encryptedColumn("user_mfa.secret_encrypted"),
  })
  secret!: string | null;

  @Column({
    type: "text",
    nullable: true,
    name: "pending_secret_encrypted",
    transformer: encryptedColumn("user_mfa.pending_secret_encrypted"),
  })
  pendingSecret!: string | null;

  // null = sin enrolar (puede haber pendingSecret de un intento abandonado).
  @Column({ type: "timestamp", nullable: true, name: "enrolled_at" })
  enrolledAt!: Date | null;

  // Último contador TOTP aceptado: un código ya usado no vuelve a servir
  // dentro de su ventana de validez (anti-replay).
  @Column({ type: "bigint", nullable: true, name: "last_used_counter" })
  lastUsedCounter!: string | null;

  // Fallos consecutivos de código (login, confirmación, desactivación) y
  // bloqueo temporal al llegar al tope -- ver MfaService.
  @Column({ type: "integer", nullable: false, default: 0, name: "failed_attempts" })
  failedAttempts!: number;

  @Column({ type: "timestamp", nullable: true, name: "locked_until" })
  lockedUntil!: Date | null;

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
