import jwt from "jsonwebtoken";
import { afterEach, describe, expect, it } from "vitest";
import {
  JWT_AUDIENCE,
  JWT_ISSUER,
  requireJwtSecret,
  signJwt,
  verifyJwt,
} from "../../../src/identity/auth/jwt-secret.js";

// OWASP B3: HS256 + iss/aud fijados al firmar y verificar, y fortaleza del
// secreto validada (mínimo 32 bytes, sin placeholders en producción).
describe("signJwt / verifyJwt", () => {
  it("firma HS256 con iss/aud y verifica", () => {
    const token = signJwt({ id: "u1", tenantId: "t1" }, "15m");
    const header = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()) as {
      alg: string;
    };
    expect(header.alg).toBe("HS256");
    const claims = verifyJwt(token);
    expect(claims.iss).toBe(JWT_ISSUER);
    expect(claims.aud).toBe(JWT_AUDIENCE);
    expect(claims.id).toBe("u1");
  });

  it("rechaza otro algoritmo aunque la firma sea con el mismo secreto", () => {
    const token = jwt.sign({ id: "u1" }, requireJwtSecret(), {
      algorithm: "HS384",
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: "15m",
    });
    expect(() => verifyJwt(token)).toThrow();
  });

  it("rechaza alg none", () => {
    const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const token = `${encode({ alg: "none", typ: "JWT" })}.${encode({
      id: "u1",
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) + 900,
    })}.`;
    expect(() => verifyJwt(token)).toThrow();
  });

  it("rechaza iss/aud incorrectos o ausentes (token viejo sin iss/aud)", () => {
    const secret = requireJwtSecret();
    const wrongIssuer = jwt.sign({ id: "u1" }, secret, {
      algorithm: "HS256",
      issuer: "otro-emisor",
      audience: JWT_AUDIENCE,
      expiresIn: "15m",
    });
    const wrongAudience = jwt.sign({ id: "u1" }, secret, {
      algorithm: "HS256",
      issuer: JWT_ISSUER,
      audience: "otra-audiencia",
      expiresIn: "15m",
    });
    const legacy = jwt.sign({ id: "u1" }, secret, { algorithm: "HS256", expiresIn: "15m" });
    for (const token of [wrongIssuer, wrongAudience, legacy]) {
      expect(() => verifyJwt(token)).toThrow();
    }
  });
});

describe("requireJwtSecret", () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  it("sin secreto o con secreto corto no arranca", () => {
    delete process.env.JWT_SECRET;
    expect(() => requireJwtSecret()).toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = "corto";
    expect(() => requireJwtSecret()).toThrow(/32 bytes/);
    process.env.JWT_SECRET = "x".repeat(31);
    expect(() => requireJwtSecret()).toThrow(/32 bytes/);
    process.env.JWT_SECRET = "x".repeat(32);
    expect(requireJwtSecret()).toHaveLength(32);
  });

  it("en producción rechaza placeholders conocidos; fuera, los tolera", () => {
    process.env.JWT_SECRET = "change-me-your-secret-placeholder-123456";
    process.env.NODE_ENV = "production";
    expect(() => requireJwtSecret()).toThrow(/placeholder/);
    process.env.NODE_ENV = "development";
    expect(requireJwtSecret()).toContain("change-me");
  });
});
