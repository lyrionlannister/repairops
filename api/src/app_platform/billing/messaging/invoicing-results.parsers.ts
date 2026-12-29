import { matching, optional, text } from "./payment-results.parsers.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Z_]{1,64}$/;

type Json = Record<string, unknown>;

export interface DocumentResult {
  documentId: string;
  documentType: string;
  idempotencyKey: string;
}

export interface InvalidInvoiceResult {
  /** Nulos si el servicio no pudo leerlos de la solicitud. */
  requestId: string | null;
  idempotencyKey: string | null;
  code: string;
}

/** @throws {InvalidResultError} */
export function parseDocument(data: Json): DocumentResult {
  return {
    documentId: text(data["documentId"], "documentId", 100),
    documentType: text(data["documentType"], "documentType"),
    idempotencyKey: text(data["idempotencyKey"], "idempotencyKey"),
  };
}

/** @throws {InvalidResultError} */
export function parseRequestId(data: Json): string {
  return matching(data["requestId"], UUID, "requestId");
}

/** @throws {InvalidResultError} */
export function parseInvalidInvoice(data: Json): InvalidInvoiceResult {
  return {
    requestId: optional(data["requestId"], (value) => matching(value, UUID, "requestId")),
    idempotencyKey: optional(data["idempotencyKey"], (value) => text(value, "idempotencyKey")),
    code: matching(data["code"], CODE, "code"),
  };
}
