import { MigrationInterface, QueryRunner } from "typeorm";

// La aprobación de Meta es por WABA, no por taller: varios talleres en la
// cuenta de plataforma comparten la misma plantilla aprobada. Las filas cuyo
// WABA no se puede resolver (taller sin credenciales y sin cuenta de
// plataforma) se descartan; el botón de resincronizar las recrea.
export class RekeyWhatsappTemplateStatusesByWaba1795700000021 implements MigrationInterface {
  name = "RekeyWhatsappTemplateStatusesByWaba1795700000021";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD "waba_id" character varying(50)
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD "rejected_reason" character varying(100)
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD "quality_score" character varying(20)
    `);
    await queryRunner.query(`
      UPDATE "whatsapp_template_statuses" AS s
      SET "waba_id" = CASE WHEN a."owned_by_platform"
        THEN (SELECT p."waba_id" FROM "whatsapp_platform_account" AS p LIMIT 1)
        ELSE a."waba_id" END
      FROM "whatsapp_accounts" AS a
      WHERE a."id" = s."account_id"
    `);
    await queryRunner.query(`
      DELETE FROM "whatsapp_template_statuses"
      WHERE
        "waba_id" IS NULL
    `);
    await queryRunner.query(`
      DELETE FROM "whatsapp_template_statuses" AS s
      USING "whatsapp_template_statuses" AS newer
      WHERE s."waba_id" = newer."waba_id"
        AND s."catalog_entry_id" = newer."catalog_entry_id"
        AND s."id" < newer."id"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ALTER COLUMN "waba_id"
      SET NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP CONSTRAINT "FK_whatsapp_template_statuses_account_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP CONSTRAINT "FK_whatsapp_template_statuses_tenant"
    `);
    await queryRunner.query(`
      DROP INDEX "public"."IDX_whatsapp_template_statuses_account_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP CONSTRAINT "UQ_af3dbea3113bd76853e44730535"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP COLUMN "account_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP COLUMN "tenant_id"
    `);

    await queryRunner.query(`
      UPDATE "whatsapp_template_statuses" SET "status" = 'PENDING'
      WHERE "status" NOT IN ('PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED')
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses" ADD CONSTRAINT "CHK_whatsapp_template_statuses_status"
      CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED'))
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD CONSTRAINT "UQ_whatsapp_template_statuses_waba_entry" UNIQUE ("waba_id", "catalog_entry_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_whatsapp_template_statuses_meta_template_id"
      ON "whatsapp_template_statuses" ("meta_template_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_whatsapp_template_statuses_catalog_entry_id"
      ON "whatsapp_template_statuses" ("catalog_entry_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "public"."IDX_whatsapp_template_statuses_catalog_entry_id"
    `);
    await queryRunner.query(`
      DROP INDEX "public"."IDX_whatsapp_template_statuses_meta_template_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP CONSTRAINT "UQ_whatsapp_template_statuses_waba_entry"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP CONSTRAINT "CHK_whatsapp_template_statuses_status"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD "tenant_id" bigint
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD "account_id" bigint
    `);
    await queryRunner.query(`
      UPDATE "whatsapp_template_statuses" AS s
      SET "tenant_id" = e."tenant_id", "account_id" = a."id"
      FROM "whatsapp_template_catalog_entries" AS e
      JOIN "whatsapp_accounts" AS a ON a."tenant_id" = e."tenant_id"
      WHERE e."id" = s."catalog_entry_id"
    `);
    await queryRunner.query(`
      DELETE FROM "whatsapp_template_statuses"
      WHERE
        "tenant_id" IS NULL
        OR "account_id" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ALTER COLUMN "tenant_id"
      SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ALTER COLUMN "account_id"
      SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD CONSTRAINT "UQ_af3dbea3113bd76853e44730535" UNIQUE ("tenant_id", "catalog_entry_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_whatsapp_template_statuses_account_id" ON "whatsapp_template_statuses" ("account_id")
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD CONSTRAINT "FK_whatsapp_template_statuses_tenant" FOREIGN KEY ("tenant_id")
      REFERENCES "tenants" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      ADD CONSTRAINT "FK_whatsapp_template_statuses_account_id" FOREIGN KEY ("account_id")
      REFERENCES "whatsapp_accounts" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP COLUMN "quality_score"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP COLUMN "rejected_reason"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_statuses"
      DROP COLUMN "waba_id"
    `);
  }
}
