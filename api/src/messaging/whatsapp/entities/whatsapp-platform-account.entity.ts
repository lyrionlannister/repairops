import { Check, Column, CreateDateColumn, Entity, UpdateDateColumn } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { encryptedColumn } from "../../../core/security/encrypted-column.transformer.js";

// Cuenta de WhatsApp de la plataforma, la que usan los talleres sin cuenta
// propia. Sin tenant_id a propósito: es configuración de RepairOps, no de
// un taller (mismo criterio que WhatsappMetaPricing). `singleton` + su
// UNIQUE y su CHECK garantizan que haya una sola fila.
@Entity("whatsapp_platform_account")
@Check("CHK_whatsapp_platform_account_singleton", `"singleton"`)
export class WhatsappPlatformAccount extends BaseEntity {
  @Column({ type: "boolean", default: true, unique: true, name: "singleton" })
  singleton!: boolean;

  @Column({ type: "varchar", length: 50, name: "waba_id" })
  wabaId!: string;

  @Column({ type: "varchar", length: 50, name: "phone_number_id" })
  phoneNumberId!: string;

  @Column({ type: "varchar", length: 50, nullable: true, name: "app_id" })
  appId!: string | null;

  @Column({ type: "varchar", length: 32, nullable: true, name: "display_phone_number" })
  displayPhoneNumber!: string | null;

  @Column({
    type: "text",
    name: "access_token",
    transformer: encryptedColumn("whatsapp_platform_account.access_token"),
  })
  accessToken!: string;

  @Column({
    type: "text",
    nullable: true,
    name: "app_secret",
    transformer: encryptedColumn("whatsapp_platform_account.app_secret"),
  })
  appSecret!: string | null;

  // Solo el hash: el handshake de Meta compara contra él y el token nunca
  // vuelve a salir de la base.
  @Column({ type: "varchar", length: 64, nullable: true, name: "webhook_verify_token_hash" })
  webhookVerifyTokenHash!: string | null;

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
