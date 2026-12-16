import { createHash, timingSafeEqual } from "node:crypto";

// Comparación en tiempo constante de secretos (OWASP M1): se hashean ambos
// lados primero para que timingSafeEqual siempre reciba buffers del mismo
// largo (con largos distintos lanzaría, y el largo ya filtraría información).
export function safeEqual(a: string, b: string): boolean {
  const digestA = createHash("sha256").update(a).digest();
  const digestB = createHash("sha256").update(b).digest();
  return timingSafeEqual(digestA, digestB);
}

export function hashN8nToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
