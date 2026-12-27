import { getRequestMeta } from "../http/request-context.js";
import { getCurrentTenantPublicId } from "../tenancy/tenant-public-ids.js";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const SERVICE = "repairops-api";
const REDACTED = "[oculto]";
const SENSITIVE_KEY = /pass(word)?|contrase|token|secret|authorization|cookie|api_?key|cvc|card_?number/i;
const MAX_DEPTH = 5;
const RESERVED_KEYS = new Set(["timestamp", "level", "service", "message", "requestId", "tenantId", "userId", "action"]);

const WRITERS: Record<Level, (line: string) => void> = {
  debug: (line) => console.debug(line),
  info: (line) => console.log(line),
  warn: (line) => console.warn(line),
  error: (line) => console.error(line),
};

// Lista blanca de campos: el resto de propiedades de un error (los parámetros de una
// consulta, la petición de un cliente HTTP) puede traer datos personales o secretos.
function describeError(error: Error, depth: number): Fields {
  const { code, status } = error as Error & { code?: unknown; status?: unknown };
  return {
    name: error.name,
    message: error.message,
    ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
    ...(typeof status === "number" ? { status } : {}),
    ...(error.stack ? { stack: error.stack } : {}),
    ...(error.cause instanceof Error && depth < MAX_DEPTH
      ? { cause: describeError(error.cause, depth + 1) }
      : {}),
  };
}

function sanitize(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return describeError(value, depth);
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object" || value === null || value instanceof Date) return value;
  if (depth >= MAX_DEPTH) return "[truncado]";
  if (Array.isArray(value)) return value.map((item) => sanitize(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? REDACTED : sanitize(item, depth + 1),
    ]),
  );
}

function fieldsOf(detail: unknown): Fields {
  if (detail === undefined) return {};
  if (detail instanceof Error) return { error: sanitize(detail) };
  if (typeof detail !== "object" || detail === null || Array.isArray(detail)) {
    return { detail: sanitize(detail) };
  }
  return Object.fromEntries(
    Object.entries(sanitize(detail) as Fields).map(([key, value]) => [
      RESERVED_KEYS.has(key) ? `detail_${key}` : key,
      value,
    ]),
  );
}

function write(level: Level, message: string, details: unknown[]): void {
  const meta = getRequestMeta();
  WRITERS[level](
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      service: SERVICE,
      message,
      requestId: meta?.requestId,
      tenantId: meta?.tenantId ?? getCurrentTenantPublicId(),
      userId: meta?.userId,
      action: meta?.action,
      ...Object.assign({}, ...details.map(fieldsOf)),
    }),
  );
}

export const logger = {
  debug: (message: string, ...details: unknown[]): void => {
    if (process.env["NODE_ENV"] !== "production") write("debug", message, details);
  },
  info: (message: string, ...details: unknown[]): void => write("info", message, details),
  warn: (message: string, ...details: unknown[]): void => write("warn", message, details),
  error: (message: string, ...details: unknown[]): void => write("error", message, details),
};
