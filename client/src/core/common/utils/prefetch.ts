import type { PrefetchEntry } from "../types/prefetch";

// RoutePrefetch y early-prefetch piden aquí los GET iniciales de una vista en paralelo con la
// descarga de su chunk; useApiClient consume la respuesta cuando el hook pide la misma URL.
// Una entrada sin consumir caduca: si el hook nunca la pide, no se sirve a una carga posterior.
const PREFETCH_TTL_MS = 10_000;

const pending = new Map<string, PrefetchEntry>();

const purgeExpired = (now: number) => {
  for (const [endpoint, entry] of pending) {
    if (now - entry.at >= PREFETCH_TTL_MS) pending.delete(endpoint);
  }
};

export const prefetchGet = (endpoint: string): void => {
  const now = Date.now();
  purgeExpired(now);
  if (pending.has(endpoint)) return;
  const response = fetch(`${import.meta.env.VITE_API_BASE_URL}${endpoint}`, {
    credentials: "include",
  });
  response.catch(() => pending.delete(endpoint));
  pending.set(endpoint, { response, at: now });
};

export const takePrefetched = (endpoint: string): Promise<Response> | null => {
  const entry = pending.get(endpoint);
  if (!entry) return null;
  pending.delete(endpoint);
  return Date.now() - entry.at < PREFETCH_TTL_MS ? entry.response : null;
};

// Además deja el JSON a mano para que un hook arranque con él en su primer render. El clone
// se hace al resolver, antes de que useApiClient lea el cuerpo de la respuesta original.
export const prefetchJson = (endpoint: string): Promise<void> => {
  prefetchGet(endpoint);
  const entry = pending.get(endpoint);
  if (!entry) return Promise.resolve();
  entry.parsed ??= entry.response
    .then((response) => (response.ok ? response.clone().json() : undefined))
    .then((data: unknown) => {
      entry.data = data;
    })
    .catch(() => undefined);
  return entry.parsed;
};

export const peekPrefetched = <T>(endpoint: string): T | undefined =>
  pending.get(endpoint)?.data as T | undefined;
