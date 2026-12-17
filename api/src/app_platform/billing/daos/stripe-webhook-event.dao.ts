import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { StripeWebhookEvent } from "../entities/stripe-webhook-event.entity.js";

// Resultado de reclamar un evento (OWASP M6):
// - "claimed": este proceso debe procesarlo (nuevo, `failed` de un intento
//   anterior, o `pending` abandonado tras vencer el lease).
// - "done": ya se procesó bien; el duplicado se descarta con 200.
// - "in-progress": otro proceso lo tiene `pending` vigente; se responde 5xx
//   para que Stripe reintente más tarde (entonces será `done` o reclamable).
export type StripeWebhookClaim = "claimed" | "done" | "in-progress";

// Lease de un `pending`: si el proceso muere a mitad del procesamiento, el
// evento vuelve a ser reclamable pasado este tiempo. El procesamiento normal
// (unas queries + a lo sumo una llamada a Stripe) dura segundos.
const PENDING_LEASE = "5 minutes";

@singleton()
export class StripeWebhookEventDao extends BaseDao<StripeWebhookEvent> {
  constructor(
    @inject(repositoryToken(StripeWebhookEvent)) repository: Repository<StripeWebhookEvent>,
  ) {
    super(repository);
  }

  // Reclamo atómico en una sola sentencia: INSERT si es nuevo; si ya existe,
  // solo lo re-reclama cuando el intento anterior falló o el lease venció.
  // Dos entregas simultáneas del mismo evento no pueden reclamarlo a la vez:
  // la segunda no actualiza ninguna fila y cae a leer el estado.
  async claim(stripeEventId: string, type: string): Promise<StripeWebhookClaim> {
    const claimed: Array<{ status: string }> = await this.repository.query(
      `INSERT INTO "stripe_webhook_events"
         ("stripe_event_id", "type", "status", "attempts", "claimed_at")
       VALUES ($1, $2, 'pending', 1, CURRENT_TIMESTAMP)
       ON CONFLICT ("stripe_event_id") DO UPDATE
          SET "status" = 'pending',
              "attempts" = "stripe_webhook_events"."attempts" + 1,
              "claimed_at" = CURRENT_TIMESTAMP,
              "last_error" = NULL
        WHERE "stripe_webhook_events"."status" = 'failed'
           OR ("stripe_webhook_events"."status" = 'pending'
               AND ("stripe_webhook_events"."claimed_at" IS NULL
                    OR "stripe_webhook_events"."claimed_at"
                       < CURRENT_TIMESTAMP - INTERVAL '${PENDING_LEASE}'))
       RETURNING "status"`,
      [stripeEventId, type],
    );
    if (claimed.length > 0) return "claimed";

    const existing: Array<{ status: string }> = await this.repository.query(
      `SELECT "status" FROM "stripe_webhook_events" WHERE "stripe_event_id" = $1`,
      [stripeEventId],
    );
    return existing[0]?.status === "done" ? "done" : "in-progress";
  }

  async markDone(stripeEventId: string): Promise<void> {
    await this.repository.query(
      `UPDATE "stripe_webhook_events"
          SET "status" = 'done', "processed_at" = CURRENT_TIMESTAMP, "last_error" = NULL
        WHERE "stripe_event_id" = $1 AND "status" = 'pending'`,
      [stripeEventId],
    );
  }

  async markFailed(stripeEventId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    await this.repository.query(
      `UPDATE "stripe_webhook_events"
          SET "status" = 'failed', "last_error" = $2
        WHERE "stripe_event_id" = $1 AND "status" = 'pending'`,
      [stripeEventId, message.slice(0, 500)],
    );
  }
}
