import { MigrationInterface, QueryRunner } from "typeorm";

const PLATFORM_TENANT_ENTRY = `
  e."tenant_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "whatsapp_accounts" AS a WHERE a."tenant_id" = e."tenant_id" AND NOT a."owned_by_platform"
  )`;

// Un taller en la cuenta de plataforma ya no tiene plantillas propias: las
// suyas se vuelven plantillas de plataforma (una por nombre e idioma de Meta,
// que es como Meta las identifica), con su estado de aprobación, y el taller
// conserva el uso que tenía por evento.
export class CreateWhatsappTemplateUsages1795700000022 implements MigrationInterface {
  name = "CreateWhatsappTemplateUsages1795700000022";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "whatsapp_template_usages" (
        "id" BIGSERIAL NOT NULL,
        "public_id" uuid NOT NULL DEFAULT uuidv7(),
        "tenant_id" bigint NOT NULL,
        "catalog_entry_id" bigint NOT NULL,
        "trigger_event" character varying(100) NOT NULL,
        "enabled" boolean NOT NULL DEFAULT true,
        "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(),
        "fecha_actualizacion" TIMESTAMP DEFAULT now(),
        CONSTRAINT "UQ_c19b360961e632a3a1fed2864da" UNIQUE ("public_id"),
        CONSTRAINT "UQ_whatsapp_template_usages_tenant_trigger" UNIQUE ("tenant_id", "trigger_event"),
        CONSTRAINT "PK_72ba4bea0aed8073fba6b269798" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_whatsapp_template_usages_catalog_entry_id"
      ON "whatsapp_template_usages" ("catalog_entry_id")
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_usages"
      ADD CONSTRAINT "FK_whatsapp_template_usages_tenant" FOREIGN KEY ("tenant_id")
      REFERENCES "tenants" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_usages"
      ADD CONSTRAINT "FK_whatsapp_template_usages_catalog_entry" FOREIGN KEY ("catalog_entry_id")
      REFERENCES "whatsapp_template_catalog_entries" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      INSERT INTO "whatsapp_template_catalog_entries"
        ("tenant_id", "key", "meta_name", "category", "language", "components", "header_value")
      SELECT DISTINCT ON (e."meta_name", e."language")
        NULL, e."key", e."meta_name", e."category", e."language", e."components", e."header_value"
      FROM "whatsapp_template_catalog_entries" AS e
      WHERE ${PLATFORM_TENANT_ENTRY}
      ORDER BY e."meta_name", e."language", e."id"
      ON CONFLICT DO NOTHING
    `);
    await queryRunner.query(`
      CREATE TEMP TABLE "moved_template_entries" ON COMMIT DROP AS
      SELECT e."id" AS "tenant_entry_id", e."tenant_id", s."id" AS "system_entry_id", e."trigger_event", e."enabled"
      FROM "whatsapp_template_catalog_entries" AS e
      JOIN "whatsapp_template_catalog_entries" AS s
        ON s."tenant_id" IS NULL AND s."meta_name" = e."meta_name" AND s."language" = e."language"
      WHERE ${PLATFORM_TENANT_ENTRY}
    `);
    await queryRunner.query(`
      INSERT INTO "whatsapp_template_statuses"
        ("waba_id", "catalog_entry_id", "meta_template_id", "status", "rejected_reason", "quality_score", "fecha_ultima_sincronizacion")
      SELECT DISTINCT ON (st."waba_id", m."system_entry_id")
        st."waba_id", m."system_entry_id", st."meta_template_id", st."status", st."rejected_reason", st."quality_score", st."fecha_ultima_sincronizacion"
      FROM "whatsapp_template_statuses" AS st
      JOIN "moved_template_entries" AS m ON m."tenant_entry_id" = st."catalog_entry_id"
      ORDER BY st."waba_id", m."system_entry_id", st."fecha_ultima_sincronizacion" DESC NULLS LAST
      ON CONFLICT ("waba_id", "catalog_entry_id") DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO "whatsapp_template_usages" ("tenant_id", "catalog_entry_id", "trigger_event", "enabled")
      SELECT "tenant_id", "system_entry_id", "trigger_event", "enabled"
      FROM "moved_template_entries" WHERE "trigger_event" IS NOT NULL
      ON CONFLICT DO NOTHING
    `);
    await queryRunner.query(
      `DELETE FROM "whatsapp_template_catalog_entries" AS e WHERE ${PLATFORM_TENANT_ENTRY}`,
    );
    await queryRunner.query(`
      INSERT INTO "whatsapp_template_usages" ("tenant_id", "catalog_entry_id", "trigger_event", "enabled")
      SELECT "tenant_id", "id", "trigger_event", "enabled"
      FROM "whatsapp_template_catalog_entries"
      WHERE "tenant_id" IS NOT NULL AND "trigger_event" IS NOT NULL
      ON CONFLICT DO NOTHING
    `);
    await queryRunner.query(
      `ALTER TABLE "whatsapp_template_catalog_entries" DROP COLUMN "trigger_event"`,
    );
    await queryRunner.query(
      `ALTER TABLE "whatsapp_template_catalog_entries" DROP COLUMN "enabled"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "whatsapp_template_catalog_entries" ADD "trigger_event" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "whatsapp_template_catalog_entries" ADD "enabled" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(`
      INSERT INTO "whatsapp_template_catalog_entries"
        ("tenant_id", "key", "meta_name", "category", "language", "components", "header_value", "trigger_event", "enabled")
      SELECT u."tenant_id", s."key", s."meta_name", s."category", s."language", s."components", s."header_value", u."trigger_event", u."enabled"
      FROM "whatsapp_template_usages" AS u
      JOIN "whatsapp_template_catalog_entries" AS s ON s."id" = u."catalog_entry_id" AND s."tenant_id" IS NULL
      ON CONFLICT DO NOTHING
    `);
    await queryRunner.query(`
      INSERT INTO "whatsapp_template_statuses"
        ("waba_id", "catalog_entry_id", "meta_template_id", "status", "rejected_reason", "quality_score", "fecha_ultima_sincronizacion")
      SELECT st."waba_id", e."id", st."meta_template_id", st."status", st."rejected_reason", st."quality_score", st."fecha_ultima_sincronizacion"
      FROM "whatsapp_template_catalog_entries" AS e
      JOIN "whatsapp_template_catalog_entries" AS s
        ON s."tenant_id" IS NULL AND s."meta_name" = e."meta_name" AND s."language" = e."language"
      JOIN "whatsapp_template_statuses" AS st ON st."catalog_entry_id" = s."id"
      WHERE ${PLATFORM_TENANT_ENTRY}
      ON CONFLICT ("waba_id", "catalog_entry_id") DO NOTHING
    `);
    await queryRunner.query(`
      UPDATE "whatsapp_template_catalog_entries" AS e
      SET "trigger_event" = u."trigger_event", "enabled" = u."enabled"
      FROM "whatsapp_template_usages" AS u
      WHERE u."catalog_entry_id" = e."id" AND u."tenant_id" = e."tenant_id"
    `);
    await queryRunner.query(`DROP TABLE "whatsapp_template_usages"`);
  }
}
