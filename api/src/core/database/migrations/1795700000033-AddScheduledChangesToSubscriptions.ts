import { MigrationInterface, QueryRunner } from "typeorm";

export class AddScheduledChangesToSubscriptions1795700000033 implements MigrationInterface {
  name = "AddScheduledChangesToSubscriptions1795700000033";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "subscriptions"
        ADD "pending_plan_id" bigint,
        ADD "pending_billing_interval" character varying(10),
        ADD "cancel_at_period_end" boolean NOT NULL DEFAULT false
    `);
    await queryRunner.query(
      `ALTER TABLE "subscriptions" ADD CONSTRAINT "CHK_subscriptions_pending_plan" CHECK (("pending_plan_id" IS NULL AND "pending_billing_interval" IS NULL) OR ("pending_plan_id" IS NOT NULL AND "pending_billing_interval" IS NOT NULL AND "pending_billing_interval" IN ('month', 'year')))`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" ADD CONSTRAINT "FK_subscriptions_pending_plan" FOREIGN KEY ("pending_plan_id") REFERENCES "plans"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "subscriptions" DROP CONSTRAINT "FK_subscriptions_pending_plan"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" DROP CONSTRAINT "CHK_subscriptions_pending_plan"`,
    );
    await queryRunner.query(`
      ALTER TABLE "subscriptions"
        DROP COLUMN "cancel_at_period_end",
        DROP COLUMN "pending_billing_interval",
        DROP COLUMN "pending_plan_id"
    `);
  }
}
