import "reflect-metadata";
import { createCipheriv, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../src/core/config/data-source.js";
import { RecryptEncryptedColumnsV11795700000000 } from "../../../src/core/database/migrations/1795700000000-RecryptEncryptedColumnsV1.js";
import { WhatsappAccount } from "../../../src/messaging/whatsapp/entities/whatsapp-account.entity.js";

function legacyToken(value: string): string {
  const iv = randomBytes(12);
  const key = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "hex");
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${ciphertext.toString("hex")}`;
}

describe("migración RecryptEncryptedColumnsV1", () => {
  const base = Date.now();
  const migration = new RecryptEncryptedColumnsV11795700000000();
  let accountId: string;

  const rawToken = async (): Promise<string> => {
    const [row] = await AppDataSource.query(
      `SELECT "access_token" FROM "whatsapp_accounts" WHERE "id" = $1`,
      [accountId],
    );
    return row.access_token;
  };

  const loadToken = async (): Promise<string> =>
    (await AppDataSource.getRepository(WhatsappAccount).findOneByOrFail({ id: accountId }))
      .accessToken;

  beforeAll(async () => {
    process.env.ENCRYPTION_KEY ??= "a".repeat(64);
    await AppDataSource.initialize();
    const account = await AppDataSource.getRepository(WhatsappAccount).save({
      tenantId: `${base}1`,
      wabaId: `waba_${base}`,
      phoneNumberId: `pn_${base}`,
      accessToken: "placeholder",
    });
    accountId = account.id;
    await AppDataSource.query(
      `UPDATE "whatsapp_accounts" SET "access_token" = $1 WHERE "id" = $2`,
      [legacyToken("token-legado"), accountId],
    );
  });

  afterAll(async () => {
    await AppDataSource.query(`DELETE FROM "whatsapp_accounts" WHERE "id" = $1`, [accountId]);
    await AppDataSource.destroy();
  });

  it("up re-cifra el formato legado a v1 con AAD y el valor no cambia", async () => {
    const queryRunner = AppDataSource.createQueryRunner();
    try {
      await migration.up(queryRunner);
    } finally {
      await queryRunner.release();
    }
    expect(await rawToken()).toMatch(/^v1:/);
    expect(await loadToken()).toBe("token-legado");
  });

  it("down regresa al formato legado y se sigue leyendo", async () => {
    const queryRunner = AppDataSource.createQueryRunner();
    try {
      await migration.down(queryRunner);
    } finally {
      await queryRunner.release();
    }
    expect(await rawToken()).not.toMatch(/^v1:/);
    expect(await loadToken()).toBe("token-legado");
  });
});
