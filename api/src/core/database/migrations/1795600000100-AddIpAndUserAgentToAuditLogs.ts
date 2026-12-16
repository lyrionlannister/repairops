import { MigrationInterface, QueryRunner } from "typeorm";

// IP y user-agent en la bitácora (OWASP B4): sin ellos, ante un incidente
// no se puede distinguir al dueño entrando desde su casa de un atacante
// probando contraseñas desde otro país. Nulos en eventos sin petición HTTP
// (jobs, sistema) y en las filas históricas.
export class AddIpAndUserAgentToAuditLogs1795600000100 implements MigrationInterface {
  name = "AddIpAndUserAgentToAuditLogs1795600000100";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      ADD COLUMN "ip" character varying(45),
      ADD COLUMN "user_agent" character varying(512)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
      DROP COLUMN "ip",
      DROP COLUMN "user_agent"
    `);
  }
}
