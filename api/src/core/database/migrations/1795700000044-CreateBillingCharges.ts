import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateBillingCharges1795700000044 implements MigrationInterface {
  name = "CreateBillingCharges1795700000044";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "billing_charges" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuidv7(),
            "tenant_id" bigint NOT NULL,
            "charge_id" uuid NOT NULL,
            "charge_type" character varying(20) NOT NULL,
            "item_code" character varying(100) NOT NULL,
            "quantity" integer NOT NULL,
            "status" character varying(20) NOT NULL,
            "amount" numeric(14,2) NOT NULL,
            "currency" character varying(3) NOT NULL,
            "tax_rate" numeric(5,2) NOT NULL,
            "lines" jsonb NOT NULL DEFAULT '[]',
            "period_starts_at" TIMESTAMP WITH TIME ZONE,
            "period_ends_at" TIMESTAMP WITH TIME ZONE,
            "invoice_status" character varying(20) NOT NULL DEFAULT 'not_requested',
            "invoice_attempt" integer NOT NULL DEFAULT '1',
            "document_id" character varying(100),
            "applied_at" TIMESTAMP WITH TIME ZONE,
            "occurred_at" TIMESTAMP WITH TIME ZONE NOT NULL,
            "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_7f04b03d851021d91cd1fc1029c" UNIQUE ("public_id"),
            CONSTRAINT "UQ_billing_charges_charge" UNIQUE ("charge_id"),
            CONSTRAINT "CHK_billing_charges_invoice_attempt" CHECK ("invoice_attempt" > 0),
            CONSTRAINT "CHK_billing_charges_quantity" CHECK ("quantity" > 0),
            CONSTRAINT "CHK_billing_charges_invoice_status" CHECK ("invoice_status" IN ('not_requested', 'requested', 'accepted', 'rejected', 'pending_country')),
            CONSTRAINT "CHK_billing_charges_status" CHECK ("status" IN ('pending', 'approved', 'declined', 'error', 'voided', 'expired')),
            CONSTRAINT "CHK_billing_charges_type" CHECK ("charge_type" IN ('subscription', 'one_off', 'balance_top_up', 'proration')),
            CONSTRAINT "PK_079feb55bcc6c842be3b30115d6" PRIMARY KEY ("id")
          )
        `);
    await queryRunner.query(`
          CREATE INDEX "IDX_billing_charges_tenant" ON "billing_charges" ("tenant_id")
        `);
    await queryRunner.query(`
          ALTER TABLE "billing_charges"
          ADD CONSTRAINT "FK_billing_charges_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_charges" DROP CONSTRAINT "FK_billing_charges_tenant"
        `);
    await queryRunner.query(`
          DROP INDEX "public"."IDX_billing_charges_tenant"
        `);
    await queryRunner.query(`
          DROP TABLE "billing_charges"
        `);
  }
}
