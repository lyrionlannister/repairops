import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  Unique,
} from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

export const OUTBOX_TARGETS = ["payments", "invoicing"] as const;
export type OutboxTarget = (typeof OUTBOX_TARGETS)[number];

export const OUTBOX_STATUSES = ["pending", "sent", "failed"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/**
 * Mensajes por publicar hacia pagos y facturación. Se escriben en la misma transacción que el
 * cambio que los origina.
 */
@Entity("billing_outbox")
@Unique("UQ_billing_outbox_message", ["messageId"])
@Unique("UQ_billing_outbox_target_key", ["target", "idempotencyKey"])
@Index("IDX_billing_outbox_tenant", ["tenantId"])
@Index("IDX_billing_outbox_pending", ["target", "id"], { where: `"status" = 'pending'` })
@Check("CHK_billing_outbox_target", `"target" IN ('payments', 'invoicing')`)
@Check("CHK_billing_outbox_status", `"status" IN ('pending', 'sent', 'failed')`)
export class BillingOutbox extends BaseEntity {
  @Column({ type: "bigint", nullable: true, name: "tenant_id" })
  tenantId!: string | null;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_billing_outbox_tenant" })
  tenant?: Tenant | null;

  /** Identificador AMQP del mensaje, estable entre reintentos. */
  @Column({ type: "uuid", name: "message_id" })
  messageId!: string;

  @Column({ type: "varchar", length: 20, name: "target" })
  target!: OutboxTarget;

  @Column({ type: "varchar", length: 50, name: "type" })
  type!: string;

  @Column({ type: "varchar", length: 200, name: "idempotency_key" })
  idempotencyKey!: string;

  @Column({ type: "jsonb", name: "payload" })
  payload!: Record<string, unknown>;

  @Column({ type: "varchar", length: 20, name: "status", default: "pending" })
  status!: OutboxStatus;

  @Column({ type: "integer", name: "attempts", default: 0 })
  attempts!: number;

  @Column({ type: "text", nullable: true, name: "last_error" })
  lastError!: string | null;

  @Column({ type: "varchar", length: 64, name: "request_hash" })
  requestHash!: string;

  /** Cuándo respondió el servicio destino a este mensaje, con registro o rechazo. */
  @Column({ type: "timestamptz", nullable: true, name: "resolved_at" })
  resolvedAt!: Date | null;

  @CreateDateColumn({
    type: "timestamptz",
    name: "fecha_creacion",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;
}
