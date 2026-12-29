import { MigrationInterface, QueryRunner } from "typeorm";

export class AddCheckoutToBillingCharges1795700000050 implements MigrationInterface {
  name = "AddCheckoutToBillingCharges1795700000050";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_charges"
            ADD "checkout_url" text,
            ADD "checkout_expires_at" TIMESTAMP WITH TIME ZONE,
            ADD "failure_reason" character varying(500)
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_charges"
            DROP COLUMN "failure_reason",
            DROP COLUMN "checkout_expires_at",
            DROP COLUMN "checkout_url"
        `);
  }
}
