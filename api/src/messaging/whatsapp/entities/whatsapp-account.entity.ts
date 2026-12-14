import { Column, CreateDateColumn, Entity, UpdateDateColumn, ManyToOne, JoinColumn } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { encryptedColumn } from "../../../core/security/encrypted-column.transformer.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

export type WhatsappAccountStatus = "connected" | "disconnected";

// Una fila por tenant (ver plan Fase 4, Checkpoint 1). Etapa 1: todas las filas apuntan a la
// misma cuenta piloto (ownedByPlatform: true); Etapa 2 agrega filas con
// credenciales propias por taller capturadas a mano (no Embedded Signup --
// requiere status de Meta Tech Provider, que aun no se tiene) sin cambiar
// esta forma.
@Entity("whatsapp_accounts")
export class WhatsappAccount extends BaseEntity {
  @Column({ type: "bigint", nullable: false, unique: true, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_whatsapp_accounts_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 50, nullable: false, name: "waba_id" })
  wabaId!: string;

  @Column({ type: "varchar", length: 50, nullable: false, name: "phone_number_id" })
  phoneNumberId!: string;

  @Column({
    type: "text",
    nullable: false,
    name: "access_token",
    transformer: encryptedColumn("whatsapp_accounts.access_token"),
  })
  accessToken!: string;

  // true = cuenta piloto compartida de la plataforma (Etapa 1); false =
  // cuenta propia del taller, credenciales cifradas capturadas a mano (Etapa 2).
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
