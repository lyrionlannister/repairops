import { MigrationInterface, QueryRunner } from "typeorm";

type BodyComponent = {
  type?: string;
  text?: string;
  example?: { body_text_named_params?: Array<{ param_name?: string }> };
};

type ComponentsRow = { id: string; components: BodyComponent[] };

export class AddComponentsToWhatsappTemplateCatalogEntries1795700000020 implements MigrationInterface {
  name = "AddComponentsToWhatsappTemplateCatalogEntries1795700000020";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD "components" jsonb NOT NULL DEFAULT '[]'
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD "header_value" jsonb
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD "imported_from_id" bigint
    `);
    await queryRunner.query(`
      UPDATE "whatsapp_template_catalog_entries"
      SET "components" = jsonb_build_array(
        CASE WHEN jsonb_array_length("variables") = 0
          THEN jsonb_build_object('type', 'BODY', 'text', "text")
          ELSE jsonb_build_object(
            'type', 'BODY',
            'text', "text",
            'example', jsonb_build_object(
              'body_text_named_params',
              (SELECT jsonb_agg(jsonb_build_object('param_name', name, 'example', 'ejemplo_' || name))
               FROM jsonb_array_elements_text("variables") AS name)
            )
          )
        END
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ALTER COLUMN "components"
      DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP COLUMN "text"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP COLUMN "variables"
    `);

    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP CONSTRAINT "UQ_6276c258ac43948dfcc1f332d26"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP CONSTRAINT "UQ_62b2c24361eb5dd038a4afadd61"
    `);
    await queryRunner.query(`
      DROP INDEX "public"."UQ_wa_template_catalog_system_meta_name"
    `);
    await queryRunner.query(`
      DROP INDEX "public"."UQ_wa_template_catalog_system_key"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD CONSTRAINT "UQ_wa_template_catalog_tenant_key_language" UNIQUE ("tenant_id", "key", "language")
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD CONSTRAINT "UQ_wa_template_catalog_tenant_meta_name_language" UNIQUE ("tenant_id", "meta_name", "language")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_wa_template_catalog_system_key_language"
      ON "whatsapp_template_catalog_entries" ("key", "language") WHERE "tenant_id" IS NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_wa_template_catalog_system_meta_name_language"
      ON "whatsapp_template_catalog_entries" ("meta_name", "language") WHERE "tenant_id" IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_whatsapp_template_catalog_entries_imported_from_id"
      ON "whatsapp_template_catalog_entries" ("imported_from_id")
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD CONSTRAINT "FK_whatsapp_template_catalog_entries_imported_from" FOREIGN KEY ("imported_from_id")
      REFERENCES "whatsapp_template_catalog_entries" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [duplicated] = (await queryRunner.query(`
      SELECT 1 FROM "whatsapp_template_catalog_entries"
      GROUP BY "tenant_id", "key" HAVING count(*) > 1
      UNION ALL
      SELECT 1 FROM "whatsapp_template_catalog_entries"
      GROUP BY "tenant_id", "meta_name" HAVING count(*) > 1
      LIMIT 1
    `)) as unknown[];
    if (duplicated) {
      throw new Error(
        "No se puede revertir: hay plantillas con la misma clave o nombre en varios idiomas",
      );
    }

    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP CONSTRAINT "FK_whatsapp_template_catalog_entries_imported_from"
    `);
    await queryRunner.query(`
      DROP INDEX "public"."IDX_whatsapp_template_catalog_entries_imported_from_id"
    `);
    await queryRunner.query(`
      DROP INDEX "public"."UQ_wa_template_catalog_system_meta_name_language"
    `);
    await queryRunner.query(`
      DROP INDEX "public"."UQ_wa_template_catalog_system_key_language"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP CONSTRAINT "UQ_wa_template_catalog_tenant_meta_name_language"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP CONSTRAINT "UQ_wa_template_catalog_tenant_key_language"
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_wa_template_catalog_system_key"
      ON "whatsapp_template_catalog_entries" ("key") WHERE "tenant_id" IS NULL
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_wa_template_catalog_system_meta_name"
      ON "whatsapp_template_catalog_entries" ("meta_name") WHERE "tenant_id" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD CONSTRAINT "UQ_62b2c24361eb5dd038a4afadd61" UNIQUE ("tenant_id", "key")
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD CONSTRAINT "UQ_6276c258ac43948dfcc1f332d26" UNIQUE ("tenant_id", "meta_name")
    `);

    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD "text" text NOT NULL DEFAULT ''
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ADD "variables" jsonb NOT NULL DEFAULT '[]'
    `);
    const rows = (await queryRunner.query(
      `SELECT "id", "components" FROM "whatsapp_template_catalog_entries"`,
    )) as ComponentsRow[];
    for (const row of rows) {
      const body = row.components.find((component) => component.type === "BODY");
      const variables = (body?.example?.body_text_named_params ?? [])
        .map((param) => param.param_name)
        .filter((name): name is string => typeof name === "string");
      await queryRunner.query(
        `UPDATE "whatsapp_template_catalog_entries" SET "text" = $1, "variables" = $2 WHERE "id" = $3`,
        [body?.text ?? "", JSON.stringify(variables), row.id],
      );
    }
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      ALTER COLUMN "text"
      DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP COLUMN "imported_from_id"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP COLUMN "header_value"
    `);
    await queryRunner.query(`
      ALTER TABLE "whatsapp_template_catalog_entries"
      DROP COLUMN "components"
    `);
  }
}
