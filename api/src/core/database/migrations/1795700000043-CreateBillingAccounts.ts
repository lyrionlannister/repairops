import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateBillingAccounts1795700000043 implements MigrationInterface {
  name = "CreateBillingAccounts1795700000043";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "billing_accounts" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuidv7(),
            "tenant_id" bigint NOT NULL,
            "customer_id" uuid,
            "subscription_id" uuid,
            "checkout_url" text,
            "checkout_expires_at" TIMESTAMP WITH TIME ZONE,
            "pending_plan_code" character varying(100),
            "pending_trial_ends_at" TIMESTAMP WITH TIME ZONE,
            "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_2a01df5ea2b64bb9815b21cc341" UNIQUE ("public_id"),
            CONSTRAINT "UQ_billing_accounts_subscription" UNIQUE ("subscription_id"),
            CONSTRAINT "UQ_billing_accounts_customer" UNIQUE ("customer_id"),
            CONSTRAINT "UQ_billing_accounts_tenant" UNIQUE ("tenant_id"),
            CONSTRAINT "PK_f693b4dfaa4ad064b3821cb6d79" PRIMARY KEY ("id")
          )
        `);
    await queryRunner.query(`
          ALTER TABLE "billing_accounts"
          ADD CONSTRAINT "FK_billing_accounts_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_accounts" DROP CONSTRAINT "FK_billing_accounts_tenant"
        `);
    await queryRunner.query(`
          DROP TABLE "billing_accounts"
        `);
  }
}
