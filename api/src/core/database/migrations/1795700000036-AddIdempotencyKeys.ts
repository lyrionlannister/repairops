import { MigrationInterface, QueryRunner } from "typeorm";

const TABLES = [
  "cash_movements",
  "customer_payments",
  "inventory_movements",
  "layaways",
  "repair_notes",
];

// Índice parcial: las filas existentes quedan sin clave, así que se crea vacío.
export class AddIdempotencyKeys1795700000036 implements MigrationInterface {
  name = "AddIdempotencyKeys1795700000036";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD "idempotency_key" character varying(100)`,
      );
      await queryRunner.query(
        `CREATE UNIQUE INDEX "UQ_${table}_idempotency" ON "${table}" ("tenant_id", "idempotency_key") WHERE idempotency_key IS NOT NULL`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [...TABLES].reverse()) {
      await queryRunner.query(`DROP INDEX "public"."UQ_${table}_idempotency"`);
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "idempotency_key"`);
    }
  }
}
