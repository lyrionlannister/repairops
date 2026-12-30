import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  UpdateDateColumn,
} from "typeorm";
import { BaseEntity } from "../../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../../core/tenancy/entities/tenant.entity.js";

export const WOMPI_PAYMENT_SOURCE_TYPES = ["CARD", "NEQUI"] as const;
export type WompiPaymentSourceType = (typeof WOMPI_PAYMENT_SOURCE_TYPES)[number];

export const WOMPI_PAYMENT_SOURCE_STATUSES = ["pending", "active", "replaced", "failed"] as const;
export type WompiPaymentSourceStatus = (typeof WOMPI_PAYMENT_SOURCE_STATUSES)[number];

export const WOMPI_PAYMENT_SOURCE_FAILURES = [
  "declined",
  "authentication_error",
  "not_supported",
  "expired",
  "superseded",
] as const;
export type WompiPaymentSourceFailure = (typeof WOMPI_PAYMENT_SOURCE_FAILURES)[number];

// Nunca PAN ni CVC: solo el id de la fuente tokenizada en Wompi y lo que
// hace falta para mostrarla ("Mastercard •••• 4242, vence 08/29").
@Entity("wompi_payment_sources")
@Index("UQ_wompi_payment_sources_active", ["tenantId"], {
  unique: true,
  where: `"status" = 'active'`,
})
@Index("UQ_wompi_payment_sources_pending", ["tenantId"], {
  unique: true,
  where: `"status" = 'pending'`,
})
@Check(
  "CHK_wompi_payment_sources_failure",
  `("status" = 'failed') = ("failure_reason" IS NOT NULL)`,
)
export class WompiPaymentSource extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_wompi_payment_sources_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 40, unique: true, name: "wompi_source_id" })
  wompiSourceId!: string;

  @Column({
    type: "enum",
    enum: WOMPI_PAYMENT_SOURCE_TYPES,
    enumName: "wompi_payment_source_type",
    name: "type",
  })
  type!: WompiPaymentSourceType;

  @Column({ type: "varchar", length: 30, nullable: true, name: "brand" })
  brand!: string | null;

  @Column({ type: "varchar", length: 4, nullable: true, name: "last_four" })
  lastFour!: string | null;

  @Column({ type: "smallint", nullable: true, name: "exp_month" })
  expMonth!: number | null;

  @Column({ type: "smallint", nullable: true, name: "exp_year" })
  expYear!: number | null;

  @Column({ type: "varchar", length: 255, name: "customer_email" })
  customerEmail!: string;

  // 3RI (cobro automático sin el titular presente) solo está disponible para
  // Mastercard según Wompi; el resto paga cada periodo por Web Checkout.
  @Column({ type: "boolean", name: "auto_charge" })
  autoCharge!: boolean;

  @Column({
    type: "enum",
    enum: WOMPI_PAYMENT_SOURCE_STATUSES,
    enumName: "wompi_payment_source_status",
    default: "active",
    name: "status",
  })
  status!: WompiPaymentSourceStatus;

  @Column({
    type: "enum",
    enum: WOMPI_PAYMENT_SOURCE_FAILURES,
    enumName: "wompi_payment_source_failure",
    nullable: true,
    name: "failure_reason",
  })
  failureReason!: WompiPaymentSourceFailure | null;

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
