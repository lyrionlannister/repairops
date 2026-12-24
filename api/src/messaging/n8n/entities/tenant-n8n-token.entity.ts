import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

// Token interno de n8n por tenant (OWASP M1): reemplaza el secreto global
// N8N_INTERNAL_TOKEN, que dejaba leer datos de cualquier taller cambiando el
// header X-Tenant-Public-Id. Solo se guarda el hash SHA-256 (mismo criterio
// que RefreshToken/TenantInvitation): el valor en claro se muestra una sola
// vez al generarlo/rotarlo y nunca se puede recuperar de la base.
//
// `purpose` distingue el token estable de los workflows del taller
// ("workflow", sin expiración, rotable por owner/platform) de los efímeros
// de importación ("import", vencen solos): el trigger de import-staging no
// puede recuperar el token estable desde su hash, así que emite uno corto
// por importación y lo manda en el formulario, igual que antes mandaba el
// global. Puede haber varias filas activas por tenant (rotación e imports
// en curso no se pisan); revocar es poner `revokedAt`.
export type TenantN8nTokenPurpose = "workflow" | "import";

@Entity("tenant_n8n_tokens")
@Index("IDX_tenant_n8n_tokens_tenant", ["tenantId", "purpose"])
export class TenantN8nToken extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_tenant_n8n_tokens_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 64, unique: true, name: "token_hash" })
  tokenHash!: string;

  @Column({ type: "varchar", length: 16, nullable: false, name: "purpose" })
  purpose!: TenantN8nTokenPurpose;

  @Column({ type: "timestamp", nullable: true, name: "expires_at" })
  expiresAt!: Date | null;

  @Column({ type: "timestamp", nullable: true, name: "revoked_at" })
  revokedAt!: Date | null;

  @Column({ type: "timestamp", nullable: true, name: "last_used_at" })
  lastUsedAt!: Date | null;

  @Column({ type: "bigint", nullable: true, name: "created_by_user_id" })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
