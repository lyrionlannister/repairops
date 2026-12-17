import { MigrationInterface, QueryRunner } from "typeorm";

// Limites de usuarios por plan segun decision de producto 2026-12-08:
// Basico 5, Crecimiento 10, Cadena 20 (antes 3/8/15). La landing publica
// estos limites; la semilla original de CreatePlans quedo desalineada.
export class UpdatePlanUserLimits1795600000031 implements MigrationInterface {
  name = "UpdatePlanUserLimits1795600000031";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "plans" SET "max_users" = CASE "key"
        WHEN 'basico' THEN 5
        WHEN 'crecimiento' THEN 10
        WHEN 'cadena' THEN 20
        ELSE "max_users"
      END
      WHERE "key" IN ('basico', 'crecimiento', 'cadena')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "plans" SET "max_users" = CASE "key"
        WHEN 'basico' THEN 3
        WHEN 'crecimiento' THEN 8
        WHEN 'cadena' THEN 15
        ELSE "max_users"
      END
      WHERE "key" IN ('basico', 'crecimiento', 'cadena')
    `);
  }
}
