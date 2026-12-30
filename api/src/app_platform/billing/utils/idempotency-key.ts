import type { NextFunction, Request, Response } from "express";
import { UUID } from "../../../core/http/public-id/public-id-metadata.js";

/** Responde 400 si la petición no trae un encabezado `Idempotency-Key` con un UUID. */
export function requireIdempotencyKey(req: Request, res: Response, next: NextFunction): void {
  if (!UUID.test(req.get("Idempotency-Key") ?? "")) {
    res.status(400).json({
      error: "Falta el encabezado Idempotency-Key con un identificador válido.",
      code: "IDEMPOTENCY_KEY_REQUIRED",
    });
    return;
  }
  next();
}

/** La clave de una petición que ya pasó por {@link requireIdempotencyKey}. */
export const idempotencyKeyOf = (req: Request): string =>
  (req.get("Idempotency-Key") as string).toLowerCase();
