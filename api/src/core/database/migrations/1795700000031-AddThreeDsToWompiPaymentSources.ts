import { MigrationInterface, QueryRunner } from "typeorm";

// El enum se recrea en vez de usar ADD VALUE: Postgres no deja usar un valor
// nuevo (el índice parcial de abajo) en la misma transacción que lo agrega.
export class AddThreeDsToWompiPaymentSources1795700000031 implements MigrationInterface {
  name = "AddThreeDsToWompiPaymentSources1795700000031";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.replaceStatus(queryRunner, ["pending", "active", "replaced", "failed"]);
    await queryRunner.query(
      `CREATE TYPE "public"."wompi_payment_source_failure" AS ENUM('declined', 'authentication_error', 'not_supported', 'expired', 'superseded')`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_payment_sources" ADD "failure_reason" "public"."wompi_payment_source_failure"`,
    );
    await queryRunner.query(
      `ALTER TABLE "wompi_payment_sources" ADD CONSTRAINT "CHK_wompi_payment_sources_failure" CHECK (("status" = 'failed') = ("failure_reason" IS NOT NULL))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_wompi_payment_sources_pending" ON "wompi_payment_sources" ("tenant_id") WHERE "status" = 'pending'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."UQ_wompi_payment_sources_pending"`);
    await queryRunner.query(
      `ALTER TABLE "wompi_payment_sources" DROP CONSTRAINT "CHK_wompi_payment_sources_failure"`,
    );
    await queryRunner.query(`ALTER TABLE "wompi_payment_sources" DROP COLUMN "failure_reason"`);
    await queryRunner.query(`DROP TYPE "public"."wompi_payment_source_failure"`);
    await queryRunner.query(
      `DELETE FROM "wompi_payment_sources" WHERE "status" IN ('pending', 'failed')`,
    );
    await this.replaceStatus(queryRunner, ["active", "replaced"]);
  }

  private async replaceStatus(queryRunner: QueryRunner, values: string[]): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."UQ_wompi_payment_sources_active"`);
    await queryRunner.query(
      `ALTER TYPE "public"."wompi_payment_source_status" RENAME TO "wompi_payment_source_status_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."wompi_payment_source_status" AS ENUM(${values.map((value) => `'${value}'`).join(", ")})`,
    );
    await queryRunner.query(`
      ALTER TABLE "wompi_payment_sources"
        ALTER COLUMN "status" DROP DEFAULT,
        ALTER COLUMN "status" TYPE "public"."wompi_payment_source_status" USING "status"::text::"public"."wompi_payment_source_status",
        ALTER COLUMN "status" SET DEFAULT 'active'
    `);
    await queryRunner.query(`DROP TYPE "public"."wompi_payment_source_status_old"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_wompi_payment_sources_active" ON "wompi_payment_sources" ("tenant_id") WHERE "status" = 'active'`,
    );
  }
}
