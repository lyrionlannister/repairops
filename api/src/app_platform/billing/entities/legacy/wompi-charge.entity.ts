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
import { Plan } from "../plan.entity.js";
import { Subscription } from "../subscription.entity.js";
import { WompiPaymentSource } from "./wompi-payment-source.entity.js";

export const WOMPI_CHARGE_CHANNELS = ["auto", "checkout"] as const;
export type WompiChargeChannel = (typeof WOMPI_CHARGE_CHANNELS)[number];

export const WOMPI_CHARGE_STATUSES = [
  "pending",
  "approved",
  "declined",
  "voided",
  "error",
  "expired",
] as const;
export type WompiChargeStatus = (typeof WOMPI_CHARGE_STATUSES)[number];

// Un intento de cobro de un periodo del plan. Se inserta ANTES de llamar a
// Wompi (la referencia es la clave de idempotencia): si el proceso muere a
// mitad, queda constancia del intento y el ciclo lo reconcilia contra Wompi.
// Plan, extras e intervalo se copian del momento del cobro: la factura debe
// reflejar lo que se cobró aunque la suscripción cambie después.
@Entity("wompi_charges")
@Index("IDX_wompi_charges_payment_source_id", ["paymentSourceId"])
@Index("IDX_wompi_charges_subscription_period", ["tenantId", "subscriptionId", "periodStart"])
@Index("UQ_wompi_charges_open", ["subscriptionId"], {
  unique: true,
  where: `"status" = 'pending'`,
})
@Check("CHK_wompi_charges_currency", `"currency" = 'COP'`)
@Check("CHK_wompi_charges_billing_interval", `"billing_interval" IN ('month', 'year')`)
@Check(
  "CHK_wompi_charges_amounts",
  `"base_amount" >= 0 AND "tax_amount" >= 0 AND "amount" = "base_amount" + "tax_amount"`,
)
@Check("CHK_wompi_charges_period", `"period_end" > "period_start"`)
export class WompiCharge extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_wompi_charges_tenant" })
  tenant?: Tenant;

  @Column({ type: "bigint", name: "subscription_id" })
  subscriptionId!: string;

  @ManyToOne(() => Subscription, { onDelete: "CASCADE" })
  @JoinColumn({
    name: "subscription_id",
    foreignKeyConstraintName: "FK_wompi_charges_subscription",
  })
  subscription?: Subscription;

  @Column({ type: "varchar", length: 60, unique: true, name: "reference" })
  reference!: string;

  @Column({
    type: "enum",
    enum: WOMPI_CHARGE_CHANNELS,
    enumName: "wompi_charge_channel",
    name: "channel",
  })
  channel!: WompiChargeChannel;

  @Column({ type: "bigint", name: "plan_id" })
  planId!: string;

  @ManyToOne(() => Plan)
  @JoinColumn({ name: "plan_id", foreignKeyConstraintName: "FK_wompi_charges_plan" })
  plan?: Plan;

  @Column({ type: "varchar", length: 10, name: "billing_interval" })
  billingInterval!: "month" | "year";

  @Column({ type: "integer", name: "extra_users" })
  extraUsers!: number;

  @Column({ type: "integer", name: "extra_branches" })
  extraBranches!: number;

  @Column({ type: "timestamp", name: "period_start" })
  periodStart!: Date;

  @Column({ type: "timestamp", name: "period_end" })
  periodEnd!: Date;

  @Column({ type: "decimal", precision: 12, scale: 2, name: "base_amount" })
  baseAmount!: string;

  @Column({ type: "decimal", precision: 12, scale: 2, name: "tax_amount" })
  taxAmount!: string;

  @Column({ type: "decimal", precision: 12, scale: 2, name: "amount" })
  amount!: string;

  @Column({ type: "varchar", length: 3, default: "COP", name: "currency" })
  currency!: string;

  @Column({
    type: "enum",
    enum: WOMPI_CHARGE_STATUSES,
    enumName: "wompi_charge_status",
    default: "pending",
    name: "status",
  })
  status!: WompiChargeStatus;

  @Column({ type: "bigint", nullable: true, name: "payment_source_id" })
  paymentSourceId!: string | null;

  @ManyToOne(() => WompiPaymentSource, { onDelete: "SET NULL" })
  @JoinColumn({
    name: "payment_source_id",
    foreignKeyConstraintName: "FK_wompi_charges_payment_source",
  })
  paymentSource?: WompiPaymentSource | null;

  @Column({
    type: "varchar",
    length: 60,
    nullable: true,
    unique: true,
    name: "wompi_transaction_id",
  })
  wompiTransactionId!: string | null;

  @Column({ type: "varchar", length: 255, nullable: true, name: "status_message" })
  statusMessage!: string | null;

  // Solo Web Checkout: hasta cuándo acepta pagos el enlace.
  @Column({ type: "timestamp", nullable: true, name: "expires_at" })
  expiresAt!: Date | null;

  @Column({ type: "timestamp", nullable: true, name: "settled_at" })
  settledAt!: Date | null;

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
