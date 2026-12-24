import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../config/env.js";

const ALGORITHM = "aes-256-gcm";
const NONCE_LENGTH = 12;
const CURRENT_VERSION = "v1";

// Cada versión del token apunta a su clave: rotar = agregar v2 con otra env
// var y re-cifrar, sin dejar de leer lo cifrado con v1.
const KEY_ENV_BY_VERSION: Record<string, string> = { v1: "ENCRYPTION_KEY" };

// Se lee en cada uso, no al importar el módulo, para que un test pueda
// definir la env var antes de cifrar.
function keyFor(version: string): Buffer {
  const envName = KEY_ENV_BY_VERSION[version];
  if (!envName) throw new Error("Versión de cifrado desconocida");
  const hex = env(envName);
  if (!hex || hex.length !== 64) {
    throw new Error(`${envName} debe ser un string hex de 64 caracteres (32 bytes)`);
  }
  return Buffer.from(hex, "hex");
}

export function encrypt(plaintext: string, aad?: string): string {
  const nonce = randomBytes(NONCE_LENGTH);
  const cipher = createCipheriv(ALGORITHM, keyFor(CURRENT_VERSION), nonce);
  if (aad) cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    CURRENT_VERSION,
    nonce.toString("base64url"),
    ciphertext.toString("base64url"),
    tag.toString("base64url"),
  ].join(":");
}

export function decrypt(token: string, aad?: string): string {
  const parts = token.split(":");
  if (parts.length === 3) return decryptLegacy(parts);
  if (parts.length !== 4) throw new Error("Token cifrado inválido");

  const [version, nonce, ciphertext, tag] = parts;
  const decipher = createDecipheriv(ALGORITHM, keyFor(version), Buffer.from(nonce, "base64url"));
  if (aad) decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function isCurrentFormat(token: string): boolean {
  return token.startsWith(`${CURRENT_VERSION}:`);
}

// Formato previo a v1 (`iv:authTag:ciphertext` en hex, sin AAD): solo se lee,
// la migración RecryptEncryptedColumnsV1 lo reescribe a v1.
function decryptLegacy([ivHex, tagHex, ciphertextHex]: string[]): string {
  const decipher = createDecipheriv(ALGORITHM, keyFor("v1"), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
