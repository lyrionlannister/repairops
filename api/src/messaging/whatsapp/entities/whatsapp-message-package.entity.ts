import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

/**
 * Paquetes extra de mensajes de WhatsApp comprados: un registro por compra, nunca un
 * contador mutable. Solo cuentan para
 * la cuota del periodo en que se compraron. Las columnas `stripe_*` ya no se escriben.
 */
@Entity("whatsapp_message_packages")
@Check("CHK_whatsapp_message_packages_messages", `"messages_granted" > 0`)
export class WhatsappMessagePackage extends BaseEntity {
  @Index("IDX_whatsapp_message_packages_tenant")
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({
    name: "tenant_id",
    foreignKeyConstraintName: "FK_whatsapp_message_packages_tenant",
  })
  tenant?: Tenant;

  @Column({
    type: "varchar",
    length: 255,
    nullable: true,
    unique: true,
    name: "stripe_checkout_session_id",
  })
  stripeCheckoutSessionId!: string | null;

  @Column({ type: "varchar", length: 60, nullable: true, name: "stripe_price_key" })
  stripePriceKey!: string | null;

  /** Cobro del servicio de pagos que acreditó el paquete; uno no se acredita dos veces. */
  @Index("UQ_whatsapp_message_packages_charge", { unique: true })
  @Column({ type: "uuid", nullable: true, name: "charge_id" })
  chargeId!: string | null;

  @Column({ type: "integer", name: "messages_granted" })
  messagesGranted!: number;

  @Column({ type: "decimal", precision: 10, scale: 2, name: "amount_paid" })
  amountPaid!: string;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
