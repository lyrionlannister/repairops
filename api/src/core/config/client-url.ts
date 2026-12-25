import { optionalEnv } from "./env.js";

const DEFAULT_CLIENT_URL = "http://localhost:5173";
const DEFAULT_CLIENT_URL_CO = "https://app.repairops.com.co";
const DEFAULT_CLIENT_URL_MX = "https://app.repairops.com.mx";

// Una sola instancia sirve Colombia y México, así que el país sale del Host
// con el que llegó la petición (nginx lo reenvía tal cual con
// `proxy_set_header Host $host`). X-Forwarded-Host no se usa a propósito:
// nginx no lo reescribe, lo controla el cliente.
export function resolveClientUrl(requestHost?: string): string {
  const host = normalizeHost(requestHost);
  if (host) {
    const countryUrls = [
      colombiaClientUrl(),
      optionalEnv("CLIENT_URL_MX", DEFAULT_CLIENT_URL_MX),
    ];
    const match = countryUrls.find((url) => hostnameOf(url) === host);
    if (match) return match;
  }
  return optionalEnv("CLIENT_URL", DEFAULT_CLIENT_URL);
}

// El regreso de Wompi y los correos del ciclo de cobro no tienen Host de
// petición: siempre van al dominio de Colombia.
export function colombiaClientUrl(): string {
  return optionalEnv("CLIENT_URL_CO", DEFAULT_CLIENT_URL_CO);
}

function normalizeHost(raw: string | undefined): string | null {
  const host = raw?.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  return host ? host : null;
}

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}
