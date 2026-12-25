import type { Request } from "express";

// Header Host, no req.hostname: con `trust proxy` Express prefiere
// X-Forwarded-Host, que nginx no reescribe y el cliente puede mandar a mano.
// El Host sí lo fija nginx (proxy_set_header Host $host).
export function requestHost(req: Request): string | undefined {
  return req.get("host");
}
