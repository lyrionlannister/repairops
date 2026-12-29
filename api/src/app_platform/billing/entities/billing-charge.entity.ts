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

export const BILLING_CHARGE_TYPES = [
  "subscription",
  "one_off",
  "balance_top_up",
  "proration",
] as const;
export type BillingChargeType = (typeof BILLING_CHARGE_TYPES)[number];

export const BILLING_CHARGE_STATUSES = [
  "pending",
  "approved",
  "declined",
  "error",
  "voided",
  "expired",
] as const;
export type BillingChargeStatus = (typeof BILLING_CHARGE_STATUSES)[number];

export const INVOICE_STATUSES = [
  "not_requested",
  "requested",
  "accepted",
  "rejected",
  "pending_country",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Línea facturable de un cobro, tal como la informa el servicio de pagos. */
export interface BillingChargeLine {
  itemCode: string;
  description: string;
  quantity: string;
  unitPrice: string;
  taxCode: string | null;
  taxRate: string;
  unitMeasureCode: string | null;
  totalIncludesTax: boolean;
}

/** Registro local de un cobro del servicio de pagos. `amount` incluye el impuesto. */
@Entity("billing_charges")
@Unique("UQ_billing_charges_charge", ["chargeId"])
@Index("IDX_billing_charges_tenant", ["tenantId"])
@Check(
  "CHK_billing_charges_type",
  `"charge_type" IN ('subscription', 'one_off', 'balance_top_up', 'proration')`,
)
@Check(
  "CHK_billing_charges_status",
  `"status" IN ('pending', 'approved', 'declined', 'error', 'voided', 'expired')`,
)
@Check(
  "CHK_billing_charges_invoice_status",
  `"invoice_status" IN ('not_requested', 'requested', 'accepted', 'rejected', 'pending_country')`,
)
@Check("CHK_billing_charges_quantity", `"quantity" > 0`)
@Check("CHK_billing_charges_invoice_attempt", `"invoice_attempt" > 0`)
export class BillingCharge extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_billing_charges_tenant" })
  tenant?: Tenant;

  @Column({ type: "uuid", name: "charge_id" })
  chargeId!: string;

  @Column({ type: "varchar", length: 20, name: "charge_type" })
  chargeType!: BillingChargeType;

  @Column({ type: "varchar", length: 100, name: "item_code" })
  itemCode!: string;

  @Column({ type: "integer", name: "quantity" })
  quantity!: number;

  @Column({ type: "varchar", length: 20, name: "status" })
  status!: BillingChargeStatus;

  @Column({ type: "decimal", precision: 14, scale: 2, name: "amount" })
  amount!: string;

  @Column({ type: "varchar", length: 3, name: "currency" })
  currency!: string;

  @Column({ type: "decimal", precision: 5, scale: 2, name: "tax_rate" })
  taxRate!: string;

  @Column({ type: "jsonb", name: "lines", default: [] })
  lines!: BillingChargeLine[];

  @Column({ type: "timestamptz", nullable: true, name: "period_starts_at" })
  periodStartsAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true, name: "period_ends_at" })
  periodEndsAt!: Date | null;

  @Column({ type: "varchar", length: 20, name: "invoice_status", default: "not_requested" })
  invoiceStatus!: InvoiceStatus;

  /** Número del intento de facturación vigente, desde 1. */
  @Column({ type: "integer", name: "invoice_attempt", default: 1 })
  invoiceAttempt!: number;

  @Column({ type: "varchar", length: 100, nullable: true, name: "document_id" })
  documentId!: string | null;

  /** Cuándo se acreditó lo comprado; nulo mientras no se haya aplicado. */
  @Column({ type: "timestamptz", nullable: true, name: "applied_at" })
  appliedAt!: Date | null;

  /** Enlace donde pagarlo, mientras esté pendiente. */
  @Column({ type: "text", nullable: true, name: "checkout_url" })
  checkoutUrl!: string | null;

  @Column({ type: "timestamptz", nullable: true, name: "checkout_expires_at" })
  checkoutExpiresAt!: Date | null;

  /** Motivo del rechazo que informa pagos. */
  @Column({ type: "varchar", length: 500, nullable: true, name: "failure_reason" })
  failureReason!: string | null;

  @Column({ type: "timestamptz", name: "occurred_at" })
  occurredAt!: Date;

  @CreateDateColumn({
    type: "timestamptz",
    name: "fecha_creacion",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;
}
