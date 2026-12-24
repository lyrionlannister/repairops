import { MigrationInterface, QueryRunner } from "typeorm";

// FKs cuyo unico indice era el de tenant_id: leer los renglones de un apartado, devolucion
// o conteo recorria todas las filas del taller, y borrar una nota de reparacion recorria
// quotes completa para el ON DELETE SET NULL. Plan antes/despues en resources/PERF.md.
const INDEXES: Array<[string, string, string]> = [
  ["IDX_layaway_items_apartado", "layaway_items", "id_apartado"],
  ["IDX_return_items_devolucion", "return_items", "id_devolucion"],
  ["IDX_inventory_count_items_conteo", "inventory_count_items", "id_conteo"],
  ["IDX_quotes_nota_reparacion", "quotes", "id_nota_reparacion"],
];

export class AddParentForeignKeyIndexes1795600000040 implements MigrationInterface {
  name = "AddParentForeignKeyIndexes1795600000040";

  // IF NOT EXISTS: la primera version de esta migracion (timestamp ...031, ya usado por otras
  // ramas) pudo crear estos indices en bases locales; aqui debe ser un no-op.
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [name, table, column] of INDEXES) {
      await queryRunner.query(`CREATE INDEX IF NOT EXISTS "${name}" ON "${table}" ("${column}")`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [name] of [...INDEXES].reverse()) {
      await queryRunner.query(`DROP INDEX IF EXISTS "${name}"`);
    }
  }
}
