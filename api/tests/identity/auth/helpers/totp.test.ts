import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  hotpCode,
  isRecoveryCodeShape,
  normalizeRecoveryCode,
  totpCodeAt,
  totpProvisioningUri,
  verifyTotpCode,
} from "../../../../src/identity/auth/helpers/totp.js";

// Vectores de prueba RFC 6238 Apéndice B (SHA-1, secreto ASCII
// "12345678901234567890" = base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ):
// el RFC publica 8 dígitos; acá se usan los últimos 6.
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("TOTP (RFC 6238)", () => {
  it("reproduce los vectores del RFC", () => {
    expect(base32Decode(RFC_SECRET).toString("ascii")).toBe("12345678901234567890");
    expect(totpCodeAt(RFC_SECRET, 59_000)).toBe("287082"); // RFC: 94287082
    expect(totpCodeAt(RFC_SECRET, 1_111_111_109_000)).toBe("081804"); // RFC: 07081804
    expect(totpCodeAt(RFC_SECRET, 1_111_111_111_000)).toBe("050471"); // RFC: 14050471
    expect(totpCodeAt(RFC_SECRET, 1_234_567_890_000)).toBe("005924"); // RFC: 89005924
    expect(totpCodeAt(RFC_SECRET, 2_000_000_000_000)).toBe("279037"); // RFC: 69279037
    expect(totpCodeAt(RFC_SECRET, 20_000_000_000_000)).toBe("353130"); // RFC: 65353130
  });

  it("acepta la ventana ±1 paso y rechaza fuera de ella", () => {
    const now = 1_234_567_890_000;
    const counter = Math.floor(now / 30_000);
    expect(verifyTotpCode(RFC_SECRET, hotpCode(RFC_SECRET, counter), now)).toBe(counter);
    expect(verifyTotpCode(RFC_SECRET, hotpCode(RFC_SECRET, counter - 1), now)).toBe(counter - 1);
    expect(verifyTotpCode(RFC_SECRET, hotpCode(RFC_SECRET, counter + 1), now)).toBe(counter + 1);
    expect(verifyTotpCode(RFC_SECRET, hotpCode(RFC_SECRET, counter - 2), now)).toBeNull();
    expect(verifyTotpCode(RFC_SECRET, hotpCode(RFC_SECRET, counter + 2), now)).toBeNull();
    expect(verifyTotpCode(RFC_SECRET, "000000", now)).toBeNull();
    expect(verifyTotpCode(RFC_SECRET, "12345", now)).toBeNull();
    expect(verifyTotpCode(RFC_SECRET, "abcdef", now)).toBeNull();
  });

  it("base32 ida y vuelta y secreto generado de 160 bits", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
    expect(generateTotpSecret()).not.toBe(secret);
  });

  it("arma la URL otpauth para el QR", () => {
    const uri = totpProvisioningUri(RFC_SECRET, "dueno@taller.com");
    expect(uri).toContain("otpauth://totp/RepairOps%3Adueno%40taller.com");
    expect(uri).toContain(`secret=${RFC_SECRET}`);
    expect(uri).toContain("issuer=RepairOps");
    expect(uri).toContain("algorithm=SHA1");
    expect(uri).toContain("digits=6");
    expect(uri).toContain("period=30");
  });
});

describe("códigos de recuperación", () => {
  it("genera 10 códigos con forma XXXXX-XXXXX sin caracteres ambiguos", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-HJ-KM-NP-Z2-9]{5}-[A-HJ-KM-NP-Z2-9]{5}$/);
      expect(isRecoveryCodeShape(code)).toBe(true);
    }
  });

  it("el hash no depende de guiones ni mayúsculas", () => {
    expect(normalizeRecoveryCode("abcde-fghjk")).toBe("ABCDEFGHJK");
    expect(hashRecoveryCode("ABCDE-FGHJK")).toBe(hashRecoveryCode("abcdefghjk"));
    expect(hashRecoveryCode("ABCDE-FGHJK")).toMatch(/^[0-9a-f]{64}$/);
    expect(isRecoveryCodeShape("123456")).toBe(false);
  });
});
