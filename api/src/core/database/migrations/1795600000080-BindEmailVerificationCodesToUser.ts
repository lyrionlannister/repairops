import { MigrationInterface, QueryRunner } from "typeorm";

// Código de verificación atado al usuario (OWASP M4): `attempts` cuenta los
// fallos por código (se quema al llegar al máximo) y token_hash deja de ser
// único global (la búsqueda pasa a ser por usuario + código). Los códigos
// pendientes viejos se queman: nacieron con validez de 24 h y sin atadura,
// el owner pide uno nuevo con "Reenviar código" (validez de 1 h).
export class BindEmailVerificationCodesToUser1795600000080 implements MigrationInterface {
  name = "BindEmailVerificationCodesToUser1795600000080";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "email_verification_tokens"
      ADD COLUMN "attempts" integer NOT NULL DEFAULT 0
    `);
    await queryRunner.query(`
      ALTER TABLE "email_verification_tokens"
      DROP CONSTRAINT "UQ_email_verification_tokens_token_hash"
    `);
    await queryRunner.query(`
      UPDATE "email_verification_tokens"
         SET "consumed_at" = CURRENT_TIMESTAMP
       WHERE "consumed_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "email_verification_tokens" DROP COLUMN "attempts"
    `);
    // Reponer la unicidad global puede fallar si dos usuarios comparten
    // código: en ese caso hay que quemar duplicados antes de revertir.
    await queryRunner.query(`
      ALTER TABLE "email_verification_tokens"
      ADD CONSTRAINT "UQ_email_verification_tokens_token_hash" UNIQUE ("token_hash")
    `);
  }
}
