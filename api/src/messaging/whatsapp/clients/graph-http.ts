import { optionalEnv } from "../../../core/config/env.js";

const GRAPH_API_VERSION = optionalEnv("WHATSAPP_GRAPH_API_VERSION", "v21.0");
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;
// Timeout en todo fetch saliente (OWASP B1): un Meta lento no debe colgar
// jobs de la cola ni peticiones HTTP sin límite.
const GRAPH_TIMEOUT_MS = 15_000;

export class WhatsappGraphApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: unknown) {
    super(message);
  }
}

type GraphErrorBody = { error?: { message?: string } } | null;

export async function graphFetch<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${GRAPH_API_BASE}${path}`, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(GRAPH_TIMEOUT_MS),
    headers: {
      ...(typeof init?.body === "string" ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new WhatsappGraphApiError(
      (body as GraphErrorBody)?.error?.message || `Graph API respondió ${response.status}`,
      response.status,
      body,
    );
  }
  return body as T;
}
