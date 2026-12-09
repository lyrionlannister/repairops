import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateWompiCharges1795600000035 implements MigrationInterface {
  name = "CreateWompiCharges1795600000035";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."wompi_charge_channel" AS ENUM('auto', 'checkout')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."wompi_charge_status" AS ENUM('pending', 'approved', 'declined', 'voided', 'error')`,
    );
    await queryRunner.query(`
      CREATE TABLE "wompi_charges" (
        "id" BIGSERIAL NOT NULL,
        "public_id" uuid NOT NULL DEFAULT uuidv7(),
        "tenant_id" bigint NOT NULL,
        "subscription_id" bigint NOT NULL,
        "reference" character varying(60) NOT NULL,
        "channel" "public"."wompi_charge_channel" NOT NULL,
        "plan_id" bigint NOT NULL,
        "billing_interval" character varying(10) NOT NULL,
        "extra_users" integer NOT NULL,
        "extra_branches" integer NOT NULL,
        "period_start" TIMESTAMP NOT NULL,
        "period_end" TIMESTAMP NOT NULL,
        "base_amount" numeric(12,2) NOT NULL,
        "tax_amount" numeric(12,2) NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL DEFAULT 'COP',
        "status" "public"."wompi_charge_status" NOT NULL DEFAULT 'pending',
        "payment_source_id" bigint,
        "wompi_transaction_id" character varying(60),
        "status_message" character varying(255),
        "settled_at" TIMESTAMP,
        "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(),
        "fecha_actualizacion" TIMESTAMP DEFAULT now(),
        CONSTRAINT "UQ_wompi_charges_public_id" UNIQUE ("public_id"),
        CONSTRAINT "UQ_wompi_charges_reference" UNIQUE ("reference"),
        CONSTRAINT "UQ_wompi_charges_wompi_transaction_id" UNIQUE ("wompi_transaction_id"),
        CONSTRAINT "CHK_wompi_charges_period" CHECK ("period_end" > "period_start"),
        CONSTRAINT "CHK_wompi_charges_amounts" CHECK ("base_amount" >= 0 AND "tax_amount" >= 0 AND "amount" = "base_amount" + "tax_amount"),
        CONSTRAINT "CHK_wompi_charges_billing_interval" CHECK ("billing_interval" IN ('month', 'year')),
        CONSTRAINT "CHK_wompi_charges_currency" CHECK ("currency" = 'COP'),
        CONSTRAINT "PK_wompi_charges" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_wompi_charges_subscription_period" ON "wompi_charges" ("tenant_id", "subscription_id", "period_start")`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_charges" ADD CONSTRAINT "FK_wompi_charges_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_charges" ADD CONSTRAINT "FK_wompi_charges_subscription" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_charges" ADD CONSTRAINT "FK_wompi_charges_plan" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_charges" ADD CONSTRAINT "FK_wompi_charges_payment_source" FOREIGN KEY ("payment_source_id") REFERENCES "wompi_payment_sources"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "wompi_charges" DROP CONSTRAINT "FK_wompi_charges_payment_source"`,
    );
    await queryRunner.query(`ALTER TABLE "wompi_charges" DROP CONSTRAINT "FK_wompi_charges_plan"`);
    await queryRunner.query(
      `ALTER TABLE "wompi_charges" DROP CONSTRAINT "FK_wompi_charges_subscription"`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_charges" DROP CONSTRAINT "FK_wompi_charges_tenant"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_wompi_charges_subscription_period"`);
    await queryRunner.query(`DROP TABLE "wompi_charges"`);
    await queryRunner.query(`DROP TYPE "public"."wompi_charge_status"`);
    await queryRunner.query(`DROP TYPE "public"."wompi_charge_channel"`);
  }
}
