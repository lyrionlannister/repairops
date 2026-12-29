import { createHash } from "node:crypto";
import { BusinessError } from "../http/business-error.js";

// Mismo contenido, misma huella: ni el orden de las claves ni mandar null en vez de
// omitir un campo convierten un reintento en otra operación.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, child]) => child !== null && child !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, child]) => [key, canonical(child)]),
  );
}

export function hashPayload(payload: object): string {
  const plain: unknown = JSON.parse(JSON.stringify(payload));
  return createHash("sha256").update(JSON.stringify(canonical(plain))).digest("hex");
}

export function idempotencyKeyReused(): BusinessError {
  return new BusinessError(
    "Esta operación ya se registró con otros datos. Revisa el registro existente antes de repetirla",
    409,
    "IDEMPOTENCY_KEY_REUSED",
  );
}

// Repetir una operación con la misma clave devuelve el registro ya creado; con otros datos
// es un error, no un reintento. El intento que pierde la carrera puede fallar por el UNIQUE
// o por una regla que el ganador ya cambió (p. ej. la deuda ya abonada): ante cualquier
// error se busca primero el registro.
// payload null: la clave identifica por sí sola la operación y no se comparan datos.
export async function runIdempotent<T extends { idempotencyHash?: string | null }>(
  key: string | null | undefined,
  payload: object | null,
  findByKey: (key: string) => Promise<T | null>,
  run: (hash: string | null) => Promise<T>,
): Promise<T> {
  if (!key) return run(null);
  const hash = payload ? hashPayload(payload) : null;
  const replay = async (): Promise<T | null> => {
    const existing = await findByKey(key);
    if (existing?.idempotencyHash && hash && existing.idempotencyHash !== hash) {
      throw idempotencyKeyReused();
    }
    return existing;
  };
  const existing = await replay();
  if (existing) return existing;
  try {
    return await run(hash);
  } catch (error) {
    const winner = await replay();
    if (winner) return winner;
    throw error;
  }
}
