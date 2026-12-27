import { MigrationInterface, QueryRunner } from "typeorm";

// Congelado aquí a propósito: una migración aplicada no debe cambiar si cambia foldedText.
const ACCENTED = "áàäâãéèëêíìïîóòöôõúùüûñÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑ";
const PLAIN = "aaaaaeeeeiiiiooooouuuunAAAAAEEEEIIIIOOOOOUUUUN";

const INDEXES: Array<[string, string, string]> = [
  ["IDX_customers_nombre_plegado_trgm", "customers", "nombre"],
  ["IDX_inventory_items_nombre_plegado_trgm", "inventory_items", "nombre"],
  ["IDX_price_list_items_marca_plegado_trgm", "price_list_items", "marca"],
  ["IDX_price_list_items_modelo_plegado_trgm", "price_list_items", "modelo"],
];

// Los *_trgm de la migración 029 se conservan: el código ya desplegado los usa mientras
// convive con este esquema. Se retiran en una migración posterior.
export class AddAccentFoldedSearchIndexes1795700000034 implements MigrationInterface {
  name = "AddAccentFoldedSearchIndexes1795700000034";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [name, table, column] of INDEXES) {
      await queryRunner.query(
        `CREATE INDEX "${name}" ON "${table}" USING gin (lower(translate("${column}", '${ACCENTED}', '${PLAIN}')) gin_trgm_ops)`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [name] of [...INDEXES].reverse()) {
      await queryRunner.query(`DROP INDEX "public"."${name}"`);
    }
  }
}
