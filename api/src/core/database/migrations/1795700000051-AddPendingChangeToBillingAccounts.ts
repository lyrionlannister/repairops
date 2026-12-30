import { MigrationInterface, QueryRunner } from "typeorm";

export class AddPendingChangeToBillingAccounts1795700000051 implements MigrationInterface {
  name = "AddPendingChangeToBillingAccounts1795700000051";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_accounts"
            ADD "pending_change_plan_code" character varying(100),
            ADD "pending_change_version" TIMESTAMP WITH TIME ZONE,
            ADD CONSTRAINT "CHK_billing_accounts_pending_change" CHECK ("pending_change_plan_code" IS NULL OR "pending_change_plan_code" ~ '^(basico|crecimiento|cadena)-(month|year)$')
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "billing_accounts"
            DROP CONSTRAINT "CHK_billing_accounts_pending_change",
            DROP COLUMN "pending_change_version",
            DROP COLUMN "pending_change_plan_code"
        `);
  }
}
