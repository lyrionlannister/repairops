import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCatalogItems1795700000041 implements MigrationInterface {
  name = "CreateCatalogItems1795700000041";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "catalog_items" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuidv7(),
            "item_code" character varying(100) NOT NULL,
            "kind" character varying(20) NOT NULL,
            "name" character varying(200) NOT NULL,
            "active" boolean NOT NULL,
            "period" character varying(10),
            "trial_days" integer NOT NULL DEFAULT '0',
            "limits" jsonb NOT NULL DEFAULT '{}',
            "prices" jsonb NOT NULL DEFAULT '[]',
            "version" integer NOT NULL,
            CONSTRAINT "UQ_cfa0aa9a4fb9da7b6331db99e54" UNIQUE ("public_id"),
            CONSTRAINT "UQ_catalog_items_item_code" UNIQUE ("item_code"),
            CONSTRAINT "CHK_catalog_items_period" CHECK ("period" IS NULL OR "period" IN ('month', 'year')),
            CONSTRAINT "CHK_catalog_items_kind" CHECK ("kind" IN ('plan', 'package', 'top_up')),
            CONSTRAINT "PK_dd1c29828c10a599d894b9b6535" PRIMARY KEY ("id")
          )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          DROP TABLE "catalog_items"
        `);
  }
}
