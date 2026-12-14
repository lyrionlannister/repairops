import { createCipheriv, randomBytes } from "node:crypto";
import { MigrationInterface, QueryRunner } from "typeorm";
import { decrypt, encrypt } from "../../security/encryption.js";

const COLUMNS: Array<{ table: string; column: string }> = [
  { table: "whatsapp_accounts", column: "access_token" },
];

type EncryptedRow = { id: string; value: string };

const aadFor = (table: string, column: string) => `${table}.${column}`;

function encryptLegacy(plaintext: string): string {
  const iv = randomBytes(12);
  const key = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "hex");
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${ciphertext.toString("hex")}`;
}

// Sin filas que convertir no se toca ENCRYPTION_KEY: una base vacía (CI,
// entorno nuevo) migra aunque la clave no esté definida.
export class RecryptEncryptedColumnsV11795700000000 implements MigrationInterface {
  name = "RecryptEncryptedColumnsV11795700000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { table, column } of COLUMNS) {
      const rows = (await queryRunner.query(
        `SELECT "id", "${column}" AS "value" FROM "${table}" WHERE "${column}" IS NOT NULL AND "${column}" NOT LIKE 'v1:%'`,
      )) as EncryptedRow[];
      for (const row of rows) {
        const recrypted = encrypt(decrypt(row.value), aadFor(table, column));
        await queryRunner.query(`UPDATE "${table}" SET "${column}" = $1 WHERE "id" = $2`, [
          recrypted,
          row.id,
        ]);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { table, column } of COLUMNS) {
      const rows = (await queryRunner.query(
        `SELECT "id", "${column}" AS "value" FROM "${table}" WHERE "${column}" LIKE 'v1:%'`,
      )) as EncryptedRow[];
      for (const row of rows) {
        const legacy = encryptLegacy(decrypt(row.value, aadFor(table, column)));
        await queryRunner.query(`UPDATE "${table}" SET "${column}" = $1 WHERE "id" = $2`, [
          legacy,
          row.id,
        ]);
      }
    }
  }
}
