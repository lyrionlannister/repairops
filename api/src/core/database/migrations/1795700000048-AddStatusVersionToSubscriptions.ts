import { MigrationInterface, QueryRunner } from "typeorm";

export class AddStatusVersionToSubscriptions1795700000048 implements MigrationInterface {
  name = "AddStatusVersionToSubscriptions1795700000048";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "subscriptions" ADD "status_version" TIMESTAMP WITH TIME ZONE
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "subscriptions" DROP COLUMN "status_version"
        `);
  }
}
