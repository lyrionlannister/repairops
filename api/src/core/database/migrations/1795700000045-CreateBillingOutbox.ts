import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateBillingOutbox1795700000045 implements MigrationInterface {
  name = "CreateBillingOutbox1795700000045";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "billing_outbox" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuidv7(),
            "tenant_id" bigint,
            "message_id" uuid NOT NULL,
            "target" character varying(20) NOT NULL,
            "type" character varying(50) NOT NULL,
            "idempotency_key" character varying(200) NOT NULL,
            "payload" jsonb NOT NULL,
            "status" character varying(20) NOT NULL DEFAULT 'pending',
            "attempts" integer NOT NULL DEFAULT '0',
            "last_error" text,
            "request_hash" character varying(64) NOT NULL,
            "resolved_at" TIMESTAMP WITH TIME ZONE,
            "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_dfc9a56853f1b2375e2ee8b4999" UNIQUE ("public_id"),
            CONSTRAINT "UQ_billing_outbox_target_key" UNIQUE ("target", "idempotency_key"),
            CONSTRAINT "UQ_billing_outbox_message" UNIQUE ("message_id"),
            CONSTRAINT "CHK_billing_outbox_status" CHECK ("status" IN ('pending', 'sent', 'failed')),
            CONSTRAINT "CHK_billing_outbox_target" CHECK ("target" IN ('payments', 'invoicing')),
            CONSTRAINT "PK_1ef7386165fb4fdfe2ec73b8654" PRIMARY KEY ("id")
          )
        `);
    await queryRunner.query(`
          CREATE INDEX "IDX_billing_outbox_pending" ON "billing_outbox" ("target", "id") WHERE "status" = 'pending'
        `);
    await queryRunner.query(`
          CREATE INDEX "IDX_billing_outbox_tenant" ON "billing_outbox" ("tenant_id")
        `);
    await queryRunner.query(`
          ALTER TABLE "billing_outbox"
          ADD CONSTRAINT "FK_billing_outbox_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_outbox" DROP CONSTRAINT "FK_billing_outbox_tenant"
        `);
    await queryRunner.query(`
          DROP INDEX "public"."IDX_billing_outbox_tenant"
        `);
    await queryRunner.query(`
          DROP INDEX "public"."IDX_billing_outbox_pending"
        `);
    await queryRunner.query(`
          DROP TABLE "billing_outbox"
        `);
  }
}
