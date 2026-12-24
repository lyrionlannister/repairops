import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";

// IP y user-agent de la petición en curso (OWASP B4), para que la bitácora
// los registre sin que cada servicio tenga que recibirlos por parámetro.
// La IP sale de req.ip: Express la resuelve con `trust proxy = 1` (un solo
// salto, el nginx de borde), así que un X-Forwarded-For arbitrario del
// cliente no se confía más allá de ese salto.
export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

const storage = new AsyncLocalStorage<RequestMeta>();

export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const userAgent = req.headers["user-agent"];
  storage.run(
    {
      ip: req.ip ?? null,
      userAgent: typeof userAgent === "string" ? userAgent.slice(0, 512) : null,
    },
    () => next(),
  );
}

// null fuera de una petición HTTP (jobs, webhooks internos, tests que no
// montan el middleware): el evento queda sin IP/UA en vez de romper.
export function getRequestMeta(): RequestMeta | null {
  return storage.getStore() ?? null;
}

// Para tests y procesos que ya conocen la IP/UA sin pasar por Express.
export function runWithRequestMeta<T>(meta: RequestMeta, fn: () => T): T {
  return storage.run(meta, fn);
}
