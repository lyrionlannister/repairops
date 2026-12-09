import { MigrationInterface, QueryRunner } from "typeorm";

// Límites aprobados 2026-12-08 (ver resources/SPEC-colombia-wompi.md): 5/10/20
// usuarios en vez de 3/8/15. Solo sube límites, ningún taller existente queda
// por encima de su plan.
export class RaisePlanUserLimits1795600000032 implements MigrationInterface {
  name = "RaisePlanUserLimits1795600000032";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "plans" SET "max_users" = CASE "key"
        WHEN 'basico' THEN 5
        WHEN 'crecimiento' THEN 10
        WHEN 'cadena' THEN 20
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
      END
      WHERE "key" IN ('basico', 'crecimiento', 'cadena')
    `);
  }
}
