import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateBillingMethodRequests1795700000049 implements MigrationInterface {
  name = "CreateBillingMethodRequests1795700000049";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "billing_method_requests" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuidv7(),
            "tenant_id" bigint NOT NULL,
            "idempotency_key" uuid NOT NULL,
            "request_hash" character varying(64) NOT NULL,
            "method_id" uuid,
            "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_billing_method_requests_public_id" UNIQUE ("public_id"),
            CONSTRAINT "UQ_billing_method_requests_key" UNIQUE ("tenant_id", "idempotency_key"),
            CONSTRAINT "PK_billing_method_requests" PRIMARY KEY ("id")
          )
        `);
    await queryRunner.query(`
          ALTER TABLE "billing_method_requests"
          ADD CONSTRAINT "FK_billing_method_requests_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_method_requests" DROP CONSTRAINT "FK_billing_method_requests_tenant"
        `);
    await queryRunner.query(`
          DROP TABLE "billing_method_requests"
        `);
  }
}
