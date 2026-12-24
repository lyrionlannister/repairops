import { MigrationInterface, QueryRunner } from "typeorm";

// Vida absoluta de sesión de 30 días (OWASP M2): session_started_at guarda
// el login original de la familia de refresh tokens y la rotación lo
// conserva. Las filas existentes se rellenan con su fecha de creación (la
// mejor aproximación disponible: un refresh vigente nació hace ≤7 días).
export class AddSessionStartedAtToRefreshTokens1795600000070 implements MigrationInterface {
  name = "AddSessionStartedAtToRefreshTokens1795600000070";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "refresh_tokens"
      ADD COLUMN "session_started_at" TIMESTAMP NOT NULL DEFAULT now()
    `);
    await queryRunner.query(`
      UPDATE "refresh_tokens" SET "session_started_at" = "fecha_creacion"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "refresh_tokens" DROP COLUMN "session_started_at"
    `);
  }
}
