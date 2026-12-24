import { createCipheriv, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encryptedColumn } from "../../../src/core/security/encrypted-column.transformer.js";
import { decrypt, encrypt, isCurrentFormat } from "../../../src/core/security/encryption.js";

const KEY_HEX = "a".repeat(64);
const plain = "EAAGm0PX4ZsAbSuperSecretAccessToken123";
// La clave de la suite se restaura al terminar: si no, las filas que otros
// archivos cifran después quedan con KEY_HEX y no se descifran con la suya.
const suiteKey = process.env.ENCRYPTION_KEY;

afterAll(() => {
  if (suiteKey === undefined) delete process.env.ENCRYPTION_KEY;
  else process.env.ENCRYPTION_KEY = suiteKey;
});

function legacyToken(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(KEY_HEX, "hex"), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${ciphertext.toString("hex")}`;
}

describe("cifrado versionado", () => {
  beforeAll(() => {
    process.env.ENCRYPTION_KEY = KEY_HEX;
  });

  it("cifra en formato v1 y descifra con la misma AAD", () => {
    const token = encrypt(plain, "t.c");
    expect(isCurrentFormat(token)).toBe(true);
    expect(token.split(":")).toHaveLength(4);
    expect(decrypt(token, "t.c")).toBe(plain);
  });

  it("el mismo valor produce tokens distintos", () => {
    expect(encrypt(plain)).not.toBe(encrypt(plain));
  });

  it("falla con otra AAD", () => {
    const token = encrypt(plain, "whatsapp_accounts.access_token");
    expect(() => decrypt(token, "whatsapp_accounts.app_secret")).toThrow();
  });

  it("falla si el token fue alterado", () => {
    const [version, nonce, ciphertext, tag] = encrypt(plain).split(":");
    const flipped = Buffer.from(ciphertext, "base64url");
    flipped[0] ^= 1;
    expect(() => decrypt([version, nonce, flipped.toString("base64url"), tag].join(":"))).toThrow();
  });

  it("falla con otra clave", () => {
    const token = encrypt(plain);
    process.env.ENCRYPTION_KEY = "b".repeat(64);
    try {
      expect(() => decrypt(token)).toThrow();
    } finally {
      process.env.ENCRYPTION_KEY = KEY_HEX;
    }
  });

  it("lee el formato legado iv:tag:ct", () => {
    expect(decrypt(legacyToken(plain))).toBe(plain);
  });

  it("rechaza versiones desconocidas", () => {
    expect(() => decrypt("v9:a:b:c")).toThrow("Versión de cifrado desconocida");
  });
});

describe("encryptedColumn", () => {
  const column = encryptedColumn("whatsapp_accounts.access_token");

  beforeAll(() => {
    process.env.ENCRYPTION_KEY = KEY_HEX;
  });

  it("ida y vuelta con la AAD de la columna", () => {
    const stored = column.to(plain) as string;
    expect(stored).not.toContain(plain);
    expect(column.from(stored)).toBe(plain);
  });

  it("un valor de otra columna no descifra", () => {
    const other = encryptedColumn("whatsapp_accounts.app_secret").to(plain);
    expect(() => column.from(other)).toThrow();
  });

  it("lee valores legados de antes de la migración", () => {
    expect(column.from(legacyToken(plain))).toBe(plain);
  });

  it("null y undefined pasan como null", () => {
    expect(column.to(null)).toBeNull();
    expect(column.from(undefined)).toBeNull();
  });
});
