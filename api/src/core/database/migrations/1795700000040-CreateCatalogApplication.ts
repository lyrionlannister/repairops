import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCatalogApplication1795700000040 implements MigrationInterface {
  name = "CreateCatalogApplication1795700000040";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "catalog_application" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuidv7(),
            "name" character varying(100) NOT NULL,
            "active" boolean NOT NULL,
            "issuer_by_country" jsonb NOT NULL DEFAULT '{}',
            "countries_without_invoicing" jsonb NOT NULL DEFAULT '[]',
            "version" integer NOT NULL,
            CONSTRAINT "UQ_96a02ea5ee96fba87cc6544494a" UNIQUE ("public_id"),
            CONSTRAINT "UQ_catalog_application_name" UNIQUE ("name"),
            CONSTRAINT "CHK_catalog_application_name" CHECK ("name" = 'repairops'),
            CONSTRAINT "PK_3a8df9f7e1d5c4561e8a3d4c47b" PRIMARY KEY ("id")
          )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          DROP TABLE "catalog_application"
        `);
  }
}
