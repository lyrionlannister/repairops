import { MigrationInterface, QueryRunner } from "typeorm";

// Un solo cobro abierto por suscripción: es lo que impide el doble cobro por
// doble clic o por el ciclo y el dueño pagando a la vez.
export class AddOpenChargeGuardToWompiCharges1795700000032 implements MigrationInterface {
  name = "AddOpenChargeGuardToWompiCharges1795700000032";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.replaceStatus(queryRunner, [
      "pending",
      "approved",
      "declined",
      "voided",
      "error",
      "expired",
    ]);
    await queryRunner.query(`ALTER TABLE "wompi_charges" ADD "expires_at" TIMESTAMP`);
    // Queda abierto el cobro más reciente. Los demás vencen, pero si Wompi
    // llegara a aprobar uno, el webhook todavía lo acredita.
    await queryRunner.query(`
      UPDATE "wompi_charges" c
      SET "status" = 'expired', "settled_at" = now(), "status_message" = 'Reemplazado por un cobro posterior'
      WHERE c."status" = 'pending' AND EXISTS (
        SELECT 1 FROM "wompi_charges" n
        WHERE n."subscription_id" = c."subscription_id" AND n."status" = 'pending' AND n."id" > c."id"
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_wompi_charges_open" ON "wompi_charges" ("subscription_id") WHERE "status" = 'pending'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."UQ_wompi_charges_open"`);
    await queryRunner.query(`ALTER TABLE "wompi_charges" DROP COLUMN "expires_at"`);
    await queryRunner.query(
      `UPDATE "wompi_charges" SET "status" = 'error' WHERE "status" = 'expired'`,
    );
    await this.replaceStatus(queryRunner, ["pending", "approved", "declined", "voided", "error"]);
  }

  private async replaceStatus(queryRunner: QueryRunner, values: string[]): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."wompi_charge_status" RENAME TO "wompi_charge_status_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."wompi_charge_status" AS ENUM(${values.map((value) => `'${value}'`).join(", ")})`,
    );
    await queryRunner.query(`
      ALTER TABLE "wompi_charges"
        ALTER COLUMN "status" DROP DEFAULT,
        ALTER COLUMN "status" TYPE "public"."wompi_charge_status" USING "status"::text::"public"."wompi_charge_status",
        ALTER COLUMN "status" SET DEFAULT 'pending'
    `);
    await queryRunner.query(`DROP TYPE "public"."wompi_charge_status_old"`);
  }
}
