import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// TOTP estándar (RFC 6238 sobre HOTP RFC 4226): HMAC-SHA1, paso de 30 s,
// 6 dígitos, ventana de aceptación ±1 paso por desfase de reloj. Sin
// dependencia nueva: node:crypto alcanza y el QR lo pinta el cliente con
// qrcode.react (ya presente) desde la URL otpauth:// que arma el servidor.

export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1;
// 160 bits, el tamaño que recomienda RFC 4226 para el secreto compartido.
const SECRET_BYTES = 20;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(secret: string): Buffer {
  const normalized = secret.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Secreto TOTP inválido");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

// Secreto nuevo en base32, el formato que aceptan las apps autenticadoras
// para captura manual.
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

export function totpCounterAt(nowMs: number): number {
  return Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
}

// Código para un contador concreto. El contador viaja como entero de 64 bits
// big-endian (RFC 4226 §5.1).
export function hotpCode(secretBase32: string, counter: number): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secretBase32)).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function totpCodeAt(secretBase32: string, nowMs: number): string {
  return hotpCode(secretBase32, totpCounterAt(nowMs));
}

// Devuelve el contador que coincidió (para quemarlo y que el mismo código no
// sirva dos veces dentro de su ventana) o null si ninguno coincide. La
// comparación es en tiempo constante y se evalúan los tres contadores
// siempre, sin cortar en el primero que acierta.
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  nowMs: number = Date.now(),
): number | null {
  const normalized = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(normalized)) return null;
  const current = totpCounterAt(nowMs);
  let matched: number | null = null;
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta++) {
    const counter = current + delta;
    const expected = Buffer.from(hotpCode(secretBase32, counter));
    const provided = Buffer.from(normalized);
    if (timingSafeEqual(expected, provided)) matched = counter;
  }
  return matched;
}

// URL otpauth:// que el cliente convierte en QR (qrcode.react). El secreto
// en claro solo viaja en esta respuesta de enrolamiento, nunca se guarda así.
export function totpProvisioningUri(secretBase32: string, accountEmail: string): string {
  const issuer = "RepairOps";
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// Códigos de recuperación: 10 códigos de 10 caracteres de un alfabeto sin
// caracteres ambiguos (sin 0/O, 1/I/L), mostrados como XXXXX-XXXXX. En base
// solo queda el hash SHA-256 del código normalizado, igual que los demás
// tokens opacos del sistema.
export const RECOVERY_CODE_COUNT = 10;
const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(10);
    const raw = [...bytes].map((byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length]);
    codes.push(`${raw.slice(0, 5).join("")}-${raw.slice(5).join("")}`);
  }
  return codes;
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, "");
}

export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(normalizeRecoveryCode(code)).digest("hex");
}

export function isRecoveryCodeShape(code: string): boolean {
  return /^[A-Z2-9]{10}$/.test(normalizeRecoveryCode(code));
}
