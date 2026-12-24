import jwt from "jsonwebtoken";
import { env, isProduction } from "../../core/config/env.js";

// Sin fallback: un JWT_SECRET ausente firmaria/verificaria tokens con un
// secreto publico y predecible (ver audit de seguridad). Además se exige
// fortaleza mínima (OWASP B3): al menos 32 bytes, y en producción nada de
// placeholders conocidos (el de .env.example, el de tests, "change-me"...).
// Fuera de producción los placeholders se toleran para no frenar dev/tests.
// index.ts llama requireJwtSecret() al arrancar: si el secreto no sirve, el
// proceso no levanta en vez de fallar en el primer login.
const JWT_SECRET_MIN_BYTES = 32;
const PLACEHOLDER_PATTERN =
  /change[-_ ]?me|your[-_]|placeholder|example|test[-_ ]only|do[-_ ]not[-_ ]use/i;

export function requireJwtSecret(): string {
  const secret = env("JWT_SECRET");
  if (!secret) {
    throw new Error("JWT_SECRET no esta definida");
  }
  if (Buffer.byteLength(secret, "utf8") < JWT_SECRET_MIN_BYTES) {
    throw new Error(
      `JWT_SECRET es demasiado corta: se exigen al menos ${JWT_SECRET_MIN_BYTES} bytes aleatorios`,
    );
  }
  if (isProduction() && PLACEHOLDER_PATTERN.test(secret)) {
    throw new Error("JWT_SECRET parece un placeholder: genera un secreto aleatorio real");
  }
  return secret;
}

// Algoritmo, emisor y audiencia fijados al firmar Y al verificar (OWASP
// B3): un token con otro alg (none, HS384, RS256...) o de otro emisor/
// audiencia se rechaza aunque la firma HS256 sea válida. Impacto en
// sesiones vivas al desplegar: los access tokens viejos (15 min, sin
// iss/aud) dejan de verificar y el cliente renueva con el refresh token
// (opaco, no es JWT), que emite un access nuevo ya con iss/aud; como
// mucho, una petición suelta recibe 401 y se reintenta tras renovar. El
// token intermedio MFA (5 min) en curso sí obliga a repetir el login.
export const JWT_ISSUER = "repairops-api";
export const JWT_AUDIENCE = "repairops-client";

export function signJwt(payload: Record<string, unknown>, expiresIn: string): string {
  return jwt.sign(payload, requireJwtSecret(), {
    algorithm: "HS256",
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: expiresIn as jwt.SignOptions["expiresIn"],
  });
}

export function verifyJwt(token: string): jwt.JwtPayload {
  return jwt.verify(token, requireJwtSecret(), {
    algorithms: ["HS256"],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  }) as jwt.JwtPayload;
}
