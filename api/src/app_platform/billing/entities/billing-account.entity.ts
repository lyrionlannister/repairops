import { Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, Unique } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

/** Vínculo de un taller con su cliente y su suscripción en el servicio de pagos. */
@Entity("billing_accounts")
@Unique("UQ_billing_accounts_tenant", ["tenantId"])
@Unique("UQ_billing_accounts_customer", ["customerId"])
@Unique("UQ_billing_accounts_subscription", ["subscriptionId"])
@Check(
  "CHK_billing_accounts_pending_change",
  `"pending_change_plan_code" IS NULL OR "pending_change_plan_code" ~ '^(basico|crecimiento|cadena)-(month|year)$'`,
)
export class BillingAccount extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_billing_accounts_tenant" })
  tenant?: Tenant;

  @Column({ type: "uuid", nullable: true, name: "customer_id" })
  customerId!: string | null;

  @Column({ type: "uuid", nullable: true, name: "subscription_id" })
  subscriptionId!: string | null;

  @Column({ type: "text", nullable: true, name: "checkout_url" })
  checkoutUrl!: string | null;

  @Column({ type: "timestamptz", nullable: true, name: "checkout_expires_at" })
  checkoutExpiresAt!: Date | null;

  /** Plan elegido antes de que exista el cliente en pagos; se pide al registrarse el cliente. */
  @Column({ type: "varchar", length: 100, nullable: true, name: "pending_plan_code" })
  pendingPlanCode!: string | null;

  @Column({ type: "timestamptz", nullable: true, name: "pending_trial_ends_at" })
  pendingTrialEndsAt!: Date | null;

  /** Plan que pagos aplica en la próxima renovación, como `<plan>-<intervalo>`. */
  @Column({ type: "varchar", length: 100, nullable: true, name: "pending_change_plan_code" })
  pendingChangePlanCode!: string | null;

  /** `occurredAt` de la respuesta que fijó el cambio programado; una anterior se ignora. */
  @Column({ type: "timestamptz", nullable: true, name: "pending_change_version" })
  pendingChangeVersion!: Date | null;

  @CreateDateColumn({
    type: "timestamptz",
    name: "fecha_creacion",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;
}
