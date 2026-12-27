import { MigrationInterface, QueryRunner } from "typeorm";

const TABLES = [
  "cash_movements",
  "customer_payments",
  "inventory_movements",
  "layaways",
  "repair_notes",
  "returns",
  "sales",
];

// Las filas existentes quedan sin huella: su clave se sigue respondiendo sin comparar datos.
export class AddIdempotencyHashes1795700000039 implements MigrationInterface {
  name = "AddIdempotencyHashes1795700000039";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of TABLES) {
      await queryRunner.query(`ALTER TABLE "${table}" ADD "idempotency_hash" character varying(64)`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [...TABLES].reverse()) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN "idempotency_hash"`);
    }
  }
}
