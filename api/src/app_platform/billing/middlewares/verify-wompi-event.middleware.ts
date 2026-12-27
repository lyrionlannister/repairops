import { logger } from "../../../core/logging/logger.js";
import type { NextFunction, Request, Response } from "express";
import { requiredEnv } from "../../../core/config/env.js";
import { isValidEventChecksum, type WompiEvent } from "../clients/wompi.client.js";

export interface WompiEventRequest extends Request {
  wompiEvent?: WompiEvent;
}

// La firma es la única autenticación: Wompi llama sin JWT. Un evento con
// firma inválida nunca llega al servicio.
export function verifyWompiEventMiddleware(
  req: WompiEventRequest,
  res: Response,
  next: NextFunction,
): void {
  const event = req.body as WompiEvent | undefined;
  if (!event || typeof event !== "object" || !event.data || !event.signature) {
    res.sendStatus(400);
    return;
  }
  if (!isValidEventChecksum(event, requiredEnv("WOMPI_EVENTS_SECRET"))) {
    logger.warn("Evento de Wompi con firma inválida");
    res.sendStatus(401);
    return;
  }
  req.wompiEvent = event;
  next();
}
