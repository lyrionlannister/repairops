import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateTenantFiscalProfiles1795700000042 implements MigrationInterface {
  name = "CreateTenantFiscalProfiles1795700000042";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "tenant_fiscal_profiles" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuidv7(),
            "tenant_id" bigint NOT NULL,
            "country" character varying(2) NOT NULL,
            "person_type" character varying(10) NOT NULL,
            "identification_type" character varying(2),
            "identification" character varying(20) NOT NULL,
            "legal_name" character varying(200) NOT NULL,
            "municipality_code" character varying(5),
            "tax_regime" character varying(3),
            "postal_code" character varying(5),
            "email" character varying(254) NOT NULL,
            "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_9bda401c51e4909830d8c38b1c7" UNIQUE ("public_id"),
            CONSTRAINT "UQ_tenant_fiscal_profiles_tenant" UNIQUE ("tenant_id"),
            CONSTRAINT "CHK_tenant_fiscal_profiles_person_type" CHECK ("person_type" IN ('natural', 'legal')),
            CONSTRAINT "PK_fdd3f74edc1b48a475565951b58" PRIMARY KEY ("id")
          )
        `);
    await queryRunner.query(`
          ALTER TABLE "tenant_fiscal_profiles"
          ADD CONSTRAINT "FK_tenant_fiscal_profiles_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "tenant_fiscal_profiles" DROP CONSTRAINT "FK_tenant_fiscal_profiles_tenant"
        `);
    await queryRunner.query(`
          DROP TABLE "tenant_fiscal_profiles"
        `);
  }
}
