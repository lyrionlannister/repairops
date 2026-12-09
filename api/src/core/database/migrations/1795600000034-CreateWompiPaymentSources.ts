import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateWompiPaymentSources1795600000034 implements MigrationInterface {
  name = "CreateWompiPaymentSources1795600000034";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."wompi_payment_source_type" AS ENUM('CARD', 'NEQUI')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."wompi_payment_source_status" AS ENUM('active', 'replaced')`,
    );
    await queryRunner.query(`
      CREATE TABLE "wompi_payment_sources" (
        "id" BIGSERIAL NOT NULL,
        "public_id" uuid NOT NULL DEFAULT uuidv7(),
        "tenant_id" bigint NOT NULL,
        "wompi_source_id" character varying(40) NOT NULL,
        "type" "public"."wompi_payment_source_type" NOT NULL,
        "brand" character varying(30),
        "last_four" character varying(4),
        "exp_month" smallint,
        "exp_year" smallint,
        "customer_email" character varying(255) NOT NULL,
        "auto_charge" boolean NOT NULL,
        "status" "public"."wompi_payment_source_status" NOT NULL DEFAULT 'active',
        "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(),
        "fecha_actualizacion" TIMESTAMP DEFAULT now(),
        CONSTRAINT "UQ_wompi_payment_sources_public_id" UNIQUE ("public_id"),
        CONSTRAINT "UQ_wompi_payment_sources_wompi_source_id" UNIQUE ("wompi_source_id"),
        CONSTRAINT "PK_wompi_payment_sources" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_wompi_payment_sources_active" ON "wompi_payment_sources" ("tenant_id") WHERE "status" = 'active'`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_payment_sources" ADD CONSTRAINT "FK_wompi_payment_sources_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "wompi_payment_sources" DROP CONSTRAINT "FK_wompi_payment_sources_tenant"`,
    );
    await queryRunner.query(`DROP INDEX "public"."UQ_wompi_payment_sources_active"`);
    await queryRunner.query(`DROP TABLE "wompi_payment_sources"`);
    await queryRunner.query(`DROP TYPE "public"."wompi_payment_source_status"`);
    await queryRunner.query(`DROP TYPE "public"."wompi_payment_source_type"`);
  }
}
