import { MigrationInterface, QueryRunner } from "typeorm";
import { decrypt, encrypt } from "../../security/encryption.js";

const TENANT_TOKEN_AAD = "whatsapp_accounts.access_token";
const PLATFORM_TOKEN_AAD = "whatsapp_platform_account.access_token";

type PilotRow = {
  waba_id: string;
  phone_number_id: string;
  access_token: string;
  display_phone_number: string | null;
};

// Las filas `owned_by_platform` guardaban una copia de las credenciales de
// la cuenta piloto. Se mueven a whatsapp_platform_account (una sola fila) y
// las copias quedan en NULL. El app_secret y el verify token no estaban en la
// base: se completan desde env al arrancar o desde la UI de plataforma.
export class MovePlatformCredentialsOutOfWhatsappAccounts1795700000011 implements MigrationInterface {
  name = "MovePlatformCredentialsOutOfWhatsappAccounts1795700000011";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ADD "app_id" character varying(50)`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ADD "app_secret" text`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ADD "webhook_verify_token_hash" character varying(64)`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ALTER COLUMN "waba_id" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ALTER COLUMN "phone_number_id" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ALTER COLUMN "access_token" DROP NOT NULL`);

    const [pilot] = (await queryRunner.query(
      `SELECT "waba_id", "phone_number_id", "access_token", "display_phone_number"
       FROM "whatsapp_accounts" WHERE "owned_by_platform" ORDER BY "id" LIMIT 1`,
    )) as PilotRow[];
    const [existing] = (await queryRunner.query(`SELECT 1 FROM "whatsapp_platform_account"`)) as unknown[];
    if (pilot && !existing) {
      await queryRunner.query(
        `INSERT INTO "whatsapp_platform_account" ("waba_id", "phone_number_id", "access_token", "display_phone_number")
         VALUES ($1, $2, $3, $4)`,
        [
          pilot.waba_id,
          pilot.phone_number_id,
          encrypt(decrypt(pilot.access_token, TENANT_TOKEN_AAD), PLATFORM_TOKEN_AAD),
          pilot.display_phone_number,
        ],
      );
    }
    await queryRunner.query(
      `UPDATE "whatsapp_accounts"
       SET "waba_id" = NULL, "phone_number_id" = NULL, "access_token" = NULL, "display_phone_number" = NULL
       WHERE "owned_by_platform"`,
    );

    await queryRunner.query(`CREATE INDEX "IDX_whatsapp_accounts_webhook_verify_token_hash" ON "whatsapp_accounts" ("webhook_verify_token_hash")`);
    await queryRunner.query(`CREATE INDEX "IDX_whatsapp_accounts_waba_id" ON "whatsapp_accounts" ("waba_id")`);
    await queryRunner.query(
      `ALTER TABLE "whatsapp_accounts" ADD CONSTRAINT "CHK_whatsapp_accounts_own_credentials"
       CHECK ("owned_by_platform" OR ("waba_id" IS NOT NULL AND "phone_number_id" IS NOT NULL AND "access_token" IS NOT NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" DROP CONSTRAINT "CHK_whatsapp_accounts_own_credentials"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_whatsapp_accounts_waba_id"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_whatsapp_accounts_webhook_verify_token_hash"`);

    const [platform] = (await queryRunner.query(
      `SELECT "waba_id", "phone_number_id", "access_token", "display_phone_number" FROM "whatsapp_platform_account"`,
    )) as PilotRow[];
    if (platform) {
      await queryRunner.query(
        `UPDATE "whatsapp_accounts"
         SET "waba_id" = $1, "phone_number_id" = $2, "access_token" = $3, "display_phone_number" = $4
         WHERE "owned_by_platform"`,
        [
          platform.waba_id,
          platform.phone_number_id,
          encrypt(decrypt(platform.access_token, PLATFORM_TOKEN_AAD), TENANT_TOKEN_AAD),
          platform.display_phone_number,
        ],
      );
    }
    const [orphan] = (await queryRunner.query(
      `SELECT 1 FROM "whatsapp_accounts" WHERE "access_token" IS NULL LIMIT 1`,
    )) as unknown[];
    if (orphan) {
      throw new Error(
        "No se puede revertir: hay talleres en la cuenta de plataforma y no existe whatsapp_platform_account",
      );
    }

    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ALTER COLUMN "access_token" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ALTER COLUMN "phone_number_id" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" ALTER COLUMN "waba_id" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" DROP COLUMN "webhook_verify_token_hash"`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" DROP COLUMN "app_secret"`);
    await queryRunner.query(`ALTER TABLE "whatsapp_accounts" DROP COLUMN "app_id"`);
  }
}
