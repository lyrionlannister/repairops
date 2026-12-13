// Los loaders de react-router piden aquí los GET iniciales de una vista en paralelo con la
// descarga de su chunk; useApiClient consume la respuesta cuando el hook pide la misma URL.
// Una entrada sin consumir caduca: si el hook nunca la pide, no se sirve a una carga posterior.
const PREFETCH_TTL_MS = 10_000;

const pending = new Map<string, { response: Promise<Response>; at: number }>();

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
