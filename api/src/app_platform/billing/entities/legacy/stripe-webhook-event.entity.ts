import { Check, Column, CreateDateColumn, Entity } from "typeorm";
import { BaseEntity } from "../../../../core/common/entities/base.entity.js";

export type StripeWebhookEventStatus = "pending" | "done" | "failed";

// Sin tenant_id: el evento puede llegar antes de poder resolver a qué tenant
// corresponde. Idempotencia con estado (OWASP M6): reclamar el evento lo deja
// `pending`; solo pasa a `done` cuando el procesamiento terminó bien. Si el
// procesamiento falla queda `failed` y el reintento de Stripe lo reprocesa;
// un `pending` abandonado (crash a mitad) se puede reclamar de nuevo tras la
// ventana de lease del DAO. Un duplicado `done` se descarta sin reprocesar.
@Entity("stripe_webhook_events")
@Check(
  "CHK_stripe_webhook_events_status",
  `"status" IN ('pending', 'done', 'failed')`,
)
export class StripeWebhookEvent extends BaseEntity {
  @Column({ type: "varchar", length: 255, unique: true, name: "stripe_event_id" })
  stripeEventId!: string;

  @Column({ type: "varchar", length: 100, name: "type" })
  type!: string;

  @Column({ type: "varchar", length: 20, name: "status", default: "pending" })
  status!: StripeWebhookEventStatus;

  @Column({ type: "integer", name: "attempts", default: 0 })
  attempts!: number;

  @Column({ type: "timestamptz", name: "claimed_at", nullable: true })
  claimedAt!: Date | null;

  @Column({ type: "timestamptz", name: "processed_at", nullable: true })
  processedAt!: Date | null;

  @Column({ type: "varchar", length: 500, name: "last_error", nullable: true })
  lastError!: string | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
