import { MigrationInterface, QueryRunner } from "typeorm";

// Los movimientos de conteo y de reservas consumidas decían "count", "layaway" o
// "repair_note" pero guardaban el id del renglón: al traducirlo a public id salía otro
// registro o null. Un renglón ya borrado deja NULL; la reserva conserva su id original.
export class PointMovementsToTheirOrigin1795700000035 implements MigrationInterface {
  name = "PointMovementsToTheirOrigin1795700000035";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE inventory_movements m SET id_entidad_relacionada = ci.id_conteo
      FROM inventory_count_items ci
      WHERE ci.id_movimiento_aplicado = m.id AND ci.tenant_id = m.tenant_id
        AND m.tipo_entidad_relacionada = 'count'`);
    await queryRunner.query(`
      UPDATE inventory_movements m
      SET id_entidad_relacionada = COALESCE(li.id_apartado, ni.id_nota_reparacion)
      FROM inventory_reservations r
      LEFT JOIN layaway_items li ON r.tipo_entidad_relacionada = 'layaway_item'
        AND li.id = r.id_entidad_relacionada AND li.tenant_id = r.tenant_id
      LEFT JOIN repair_note_items ni ON r.tipo_entidad_relacionada = 'repair_note_item'
        AND ni.id = r.id_entidad_relacionada AND ni.tenant_id = r.tenant_id
      WHERE r.id_movimiento_consumo = m.id AND r.tenant_id = m.tenant_id`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE inventory_movements m SET id_entidad_relacionada = r.id_entidad_relacionada
      FROM inventory_reservations r
      WHERE r.id_movimiento_consumo = m.id AND r.tenant_id = m.tenant_id`);
    await queryRunner.query(`
      UPDATE inventory_movements m SET id_entidad_relacionada = ci.id
      FROM inventory_count_items ci
      WHERE ci.id_movimiento_aplicado = m.id AND ci.tenant_id = m.tenant_id
        AND m.tipo_entidad_relacionada = 'count'`);
  }
}
