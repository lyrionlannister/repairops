import { MigrationInterface, QueryRunner } from "typeorm";

// Precios Colombia aprobados 2026-12-08 (resources/SPEC-colombia-wompi.md,
// secciones 2 y 3): base sin IVA + IVA 19%. Datos de referencia que el código
// necesita para funcionar, no datos de prueba -- mismo criterio que
// CreateStripePrices.
export class CreateWompiPrices1795600000033 implements MigrationInterface {
  name = "CreateWompiPrices1795600000033";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "wompi_prices" (
        "id" BIGSERIAL NOT NULL,
        "public_id" uuid NOT NULL DEFAULT uuidv7(),
        "key" character varying(60) NOT NULL,
        "base_amount" numeric(12,2) NOT NULL,
        "tax_rate" numeric(5,2) NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL DEFAULT 'COP',
        "billing_interval" character varying(10) NOT NULL,
        "messages_granted" integer,
        "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_wompi_prices_public_id" UNIQUE ("public_id"),
        CONSTRAINT "UQ_wompi_prices_key" UNIQUE ("key"),
        CONSTRAINT "CHK_wompi_prices_billing_interval" CHECK ("billing_interval" IN ('month', 'year', 'one_time')),
        CONSTRAINT "CHK_wompi_prices_messages_granted" CHECK ("messages_granted" IS NULL OR "messages_granted" > 0),
        CONSTRAINT "CHK_wompi_prices_currency" CHECK ("currency" = 'COP'),
        CONSTRAINT "CHK_wompi_prices_amount" CHECK ("base_amount" > 0 AND "tax_rate" >= 0 AND "amount" = ROUND("base_amount" * (1 + "tax_rate" / 100), 2)),
        CONSTRAINT "PK_wompi_prices" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      INSERT INTO "wompi_prices"
        ("key", "base_amount", "tax_rate", "amount", "billing_interval", "messages_granted")
      VALUES
        ('plan_basico_monthly', 44900, 19, 53431, 'month', NULL),
        ('plan_basico_yearly', 449000, 19, 534310, 'year', NULL),
        ('plan_crecimiento_monthly', 79900, 19, 95081, 'month', NULL),
        ('plan_crecimiento_yearly', 799000, 19, 950810, 'year', NULL),
        ('plan_cadena_monthly', 139900, 19, 166481, 'month', NULL),
        ('plan_cadena_yearly', 1399000, 19, 1664810, 'year', NULL),
        ('extra_user_monthly', 9900, 19, 11781, 'month', NULL),
        ('extra_branch_monthly', 34900, 19, 41531, 'month', NULL),
        ('whatsapp_pack_500', 34900, 19, 41531, 'one_time', 500),
        ('whatsapp_pack_1000', 59900, 19, 71281, 'one_time', 1000),
        ('whatsapp_pack_2500', 139900, 19, 166481, 'one_time', 2500)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "wompi_prices"`);
  }
}
