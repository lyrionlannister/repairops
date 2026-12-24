import { MigrationInterface, QueryRunner } from "typeorm";

// Estado de idempotencia del webhook de Stripe (OWASP M6): antes la fila se
// insertaba antes de procesar y un fallo dejaba el evento marcado como
// procesado para siempre (el reintento de Stripe se descartaba). Ahora:
// pending -> done al terminar bien, pending -> failed si el procesamiento
// falla (el reintento lo reprocesa) y un pending abandonado se re-reclama
// tras el lease. Las filas existentes se marcan `done`: nacieron con la
// semántica vieja de "ya se procesó".
export class AddStatusToStripeWebhookEvents1795600000090 implements MigrationInterface {
  name = "AddStatusToStripeWebhookEvents1795600000090";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "stripe_webhook_events"
      ADD COLUMN "status" character varying(20) NOT NULL DEFAULT 'pending',
      ADD COLUMN "attempts" integer NOT NULL DEFAULT 0,
      ADD COLUMN "claimed_at" TIMESTAMP WITH TIME ZONE,
      ADD COLUMN "processed_at" TIMESTAMP WITH TIME ZONE,
      ADD COLUMN "last_error" character varying(500)
    `);
    await queryRunner.query(`
      UPDATE "stripe_webhook_events"
         SET "status" = 'done', "attempts" = 1, "processed_at" = "fecha_creacion"
    `);
    await queryRunner.query(`
      ALTER TABLE "stripe_webhook_events"
      ADD CONSTRAINT "CHK_stripe_webhook_events_status"
      CHECK ("status" IN ('pending', 'done', 'failed'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "stripe_webhook_events"
      DROP CONSTRAINT "CHK_stripe_webhook_events_status",
      DROP COLUMN "status",
      DROP COLUMN "attempts",
      DROP COLUMN "claimed_at",
      DROP COLUMN "processed_at",
      DROP COLUMN "last_error"
    `);
  }
}
