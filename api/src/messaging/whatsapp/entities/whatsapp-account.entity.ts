import { Check, Column, CreateDateColumn, Entity, Index, UpdateDateColumn, ManyToOne, JoinColumn } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { encryptedColumn } from "../../../core/security/encrypted-column.transformer.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

export type WhatsappAccountStatus = "connected" | "disconnected";

// Una fila por tenant. Con `ownedByPlatform` el taller usa la cuenta de la
// plataforma (WhatsappPlatformAccount) y esta fila no guarda credenciales;
// sin él, guarda las de su propia cuenta de Meta.
@Entity("whatsapp_accounts")
@Check("CHK_whatsapp_accounts_status", `"status" IN ('connected', 'disconnected')`)
@Index("IDX_whatsapp_accounts_waba_id", ["wabaId"])
@Index("IDX_whatsapp_accounts_webhook_verify_token_hash", ["webhookVerifyTokenHash"])
@Check(
  "CHK_whatsapp_accounts_own_credentials",
  `"owned_by_platform" OR ("waba_id" IS NOT NULL AND "phone_number_id" IS NOT NULL AND "access_token" IS NOT NULL)`,
)
export class WhatsappAccount extends BaseEntity {
  @Column({ type: "bigint", nullable: false, unique: true, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_whatsapp_accounts_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 50, nullable: true, name: "waba_id" })
  wabaId!: string | null;

  @Column({ type: "varchar", length: 50, nullable: true, name: "phone_number_id" })
  phoneNumberId!: string | null;

  @Column({
    type: "text",
    nullable: true,
    name: "access_token",
    transformer: encryptedColumn("whatsapp_accounts.access_token"),
  })
  accessToken!: string | null;

  @Column({ type: "varchar", length: 50, nullable: true, name: "app_id" })
  appId!: string | null;

  @Column({
    type: "text",
    nullable: true,
    name: "app_secret",
    transformer: encryptedColumn("whatsapp_accounts.app_secret"),
  })
  appSecret!: string | null;

  @Column({ type: "varchar", length: 64, nullable: true, name: "webhook_verify_token_hash" })
  webhookVerifyTokenHash!: string | null;

  @Column({ type: "boolean", default: true, name: "owned_by_platform" })
  ownedByPlatform!: boolean;

  // Numero al que escribe el cliente (solo digitos, con codigo de pais). Sale de
  // Meta (GET /{phone_number_id}?fields=display_phone_number) y arma el QR de la nota.
  @Column({ type: "varchar", length: 32, nullable: true, name: "display_phone_number" })
  displayPhoneNumber?: string | null;

  @Column({ type: "varchar", length: 20, default: "connected", name: "status" })
  status!: WhatsappAccountStatus;

  @CreateDateColumn({
    name: "fecha_creacion",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;

  @UpdateDateColumn({
    name: "fecha_actualizacion",
    default: null,
    onUpdate: "CURRENT_TIMESTAMP",
    nullable: true,
  })
  updatedAt!: Date;
}
