import AppDataSource from "../../src/core/config/data-source.js";
import { PointMovementsToTheirOrigin1795700000035 } from "../../src/core/database/migrations/1795700000035-PointMovementsToTheirOrigin.js";

// Ejecuta la reversa (deja la forma vieja) y luego la migración, todo en una transacción
// que se descarta: prueba el backfill sin tocar lo demás de la base.
export async function replayMovementOriginBackfill(
  movementId: string,
): Promise<{ legacy: string | null; fixed: string | null }> {
  const runner = AppDataSource.createQueryRunner();
  const migration = new PointMovementsToTheirOrigin1795700000035();
  const originOf = async (): Promise<string | null> => {
    const rows: Array<{ origin: string | null }> = await runner.query(
      `SELECT id_entidad_relacionada::text AS origin FROM inventory_movements WHERE id = $1`,
      [movementId],
    );
    return rows[0]?.origin ?? null;
  };
  await runner.startTransaction();
  try {
    await migration.down(runner);
    const legacy = await originOf();
    await migration.up(runner);
    return { legacy, fixed: await originOf() };
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
  }
}
