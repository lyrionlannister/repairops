import { MigrationInterface, QueryRunner } from "typeorm";

// Nullable sin backfill: los tenants existentes son de Stripe, que lleva la
// cuenta del trial por su lado (stripe_subscription_id).
export class AddTrialStartedAtToSubscriptions1795600000036 implements MigrationInterface {
  name = "AddTrialStartedAtToSubscriptions1795600000036";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "subscriptions" ADD "trial_started_at" TIMESTAMP`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "subscriptions" DROP COLUMN "trial_started_at"`);
  }
}
