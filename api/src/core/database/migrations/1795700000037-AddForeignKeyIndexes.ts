import { MigrationInterface, QueryRunner } from "typeorm";

const COLUMNS: ReadonlyArray<readonly [table: string, column: string]> = [
  ["price_list_items", "id_proveedor"],
  ["inventory_items", "id_proveedor"],
  ["user_branches", "branch_id"],
  ["returns", "id_venta"],
  ["return_items", "id_item_venta"],
  ["inventory_transfers", "id_item_origen"],
  ["inventory_transfers", "id_item_destino"],
  ["inventory_counts", "branch_id"],
  ["inventory_count_items", "id_item_inventario"],
  ["inventory_count_items", "id_movimiento_aplicado"],
  ["inventory_reservations", "id_movimiento_consumo"],
  ["layaway_items", "id_item_inventario"],
  ["customer_payments", "local_id"],
  ["user_roles", "role_id"],
  ["user_mfa_recovery_codes", "user_id"],
  ["wompi_charges", "payment_source_id"],
];

// Fuera quedan las FK a plans y roles.creado_por: el padre no se borra y nadie filtra por ellas.
export class AddForeignKeyIndexes1795700000037 implements MigrationInterface {
  name = "AddForeignKeyIndexes1795700000037";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column] of COLUMNS) {
      await queryRunner.query(
        `CREATE INDEX "IDX_${table}_${column}" ON "${table}" ("${column}")`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column] of [...COLUMNS].reverse()) {
      await queryRunner.query(`DROP INDEX "public"."IDX_${table}_${column}"`);
    }
  }
}
