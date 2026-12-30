import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, Unique } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

/**
 * Registros de método de pago pedidos por un taller. La fila se crea antes de llamar a pagos,
 * que no admite clave de idempotencia; `methodId` es nulo mientras la llamada está en curso.
 */
@Entity("billing_method_requests")
@Unique("UQ_billing_method_requests_key", ["tenantId", "idempotencyKey"])
export class BillingMethodRequest extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_billing_method_requests_tenant" })
  tenant?: Tenant;

  @Column({ type: "uuid", name: "idempotency_key" })
  idempotencyKey!: string;

  @Column({ type: "varchar", length: 64, name: "request_hash" })
  requestHash!: string;

  @Column({ type: "uuid", nullable: true, name: "method_id" })
  methodId!: string | null;

  @CreateDateColumn({
    type: "timestamptz",
    name: "fecha_creacion",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;
}
