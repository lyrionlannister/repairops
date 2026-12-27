import type { NextFunction, Request, Response } from "express";
import { getRequestMeta } from "./request-context.js";

const DEFAULT_CODES: Record<number, string> = {
  400: "invalid_request",
  401: "unauthenticated",
  402: "payment_required",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "payload_too_large",
  415: "unsupported_media_type",
  422: "unprocessable",
  429: "rate_limited",
  502: "provider_error",
  503: "unavailable",
};

export const defaultErrorCode = (status: number): string =>
  DEFAULT_CODES[status] ?? (status >= 500 ? "internal_error" : "invalid_request");

function isErrorBody(body: unknown): body is { error: unknown } {
  return typeof body === "object" && body !== null && "error" in body;
}

// Todo error sale con el mismo formato: `error` (mensaje), `code` estable y `requestId`.
// Va en un solo punto para que ninguna respuesta de un controlador se quede sin ellos.
export function errorEnvelope(_req: Request, res: Response, next: NextFunction): void {
  const send = res.json.bind(res);
  res.json = (body?: unknown) =>
    send(
      res.statusCode >= 400 && isErrorBody(body)
        ? { code: defaultErrorCode(res.statusCode), ...body, requestId: getRequestMeta()?.requestId }
        : body,
    );
  next();
}
