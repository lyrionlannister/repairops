import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateWhatsappPlatformAccount1795700000010 implements MigrationInterface {
  name = "CreateWhatsappPlatformAccount1795700000010";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "whatsapp_platform_account" (
        "id" BIGSERIAL NOT NULL,
        "public_id" uuid NOT NULL DEFAULT uuidv7(),
        "singleton" boolean NOT NULL DEFAULT true,
        "waba_id" character varying(50) NOT NULL,
        "phone_number_id" character varying(50) NOT NULL,
        "app_id" character varying(50),
        "display_phone_number" character varying(32),
        "access_token" text NOT NULL,
        "app_secret" text,
        "webhook_verify_token_hash" character varying(64),
        "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(),
        "fecha_actualizacion" TIMESTAMP DEFAULT now(),
        CONSTRAINT "UQ_03636a7083696b2a6a373eb62ba" UNIQUE ("public_id"),
        CONSTRAINT "UQ_9a008dfee5c9806a890e7cfe5d4" UNIQUE ("singleton"),
        CONSTRAINT "CHK_whatsapp_platform_account_singleton" CHECK ("singleton"),
        CONSTRAINT "PK_ff6192b95edaf2da52a27fb23c1" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "whatsapp_platform_account"`);
  }
}
