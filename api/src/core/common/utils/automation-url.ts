import { isProduction, optionalEnv } from "../../config/env.js";

// Validación anti-SSRF de la URL de automatización (OWASP B1): es la única
// URL saliente que configura una persona (admin de plataforma) y a la que la
// API hace POST con cada mensaje de WhatsApp, así que sin control convierte
// la API en un cliente hacia la red interna (metadata cloud, Redis, n8n).
//
// AUTOMATION_ALLOWED_DOMAINS es una lista separada por comas. Cada entrada:
//   - `ejemplo.com`            -> solo https, ese host y sus subdominios.
//   - `https://ejemplo.com`    -> igual, con esquema explícito.
//   - `https://ejemplo.com:8443` -> además exige ese puerto.
//   - `http://automation:5678` -> red interna explícita: http permitido SOLO
//     para ese host y puerto exactos (así se declara el n8n del compose).
// Un host privado/interno (IP privada, localhost, *.local, *.internal,
// metadata) solo pasa si una entrada lo nombra EXACTAMENTE (no por ser
// subdominio de una entrada): declararlo es la decisión explícita del
// operador. Sin lista: en producción la automatización queda deshabilitada
// (fail-closed, mismo criterio que el captcha M7: no tumba el arranque, pero
// no se envía nada); fuera de producción se permite http/https para no
// frenar el desarrollo local, salvo metadata cloud, bloqueado siempre.
// Limitación conocida: no se resuelve DNS, así que un dominio público de la
// lista que resuelva a una IP privada (DNS rebinding) no se detecta aquí;
// la lista la controla el operador, no el tenant.
export interface AutomationAllowlistEntry {
  host: string;
  scheme: "http:" | "https:" | null;
  port: string | null;
}

export type AutomationUrlCheck = { ok: true } | { ok: false; error: string };

export function parseAutomationAllowlist(raw: string): AutomationAllowlistEntry[] {
  return raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .map((part): AutomationAllowlistEntry => {
      if (part.includes("://")) {
        try {
          const parsed = new URL(part);
          return {
            host: normalizeHost(parsed.hostname),
            scheme: parsed.protocol === "http:" ? "http:" : "https:",
            port: parsed.port || null,
          };
        } catch {
          return { host: part, scheme: null, port: null };
        }
      }
      // `host:puerto` sin esquema: el puerto se declara pero el esquema
      // sigue siendo https salvo que se escriba http:// explícito.
      const portMatch = /^(.+):(\d{1,5})$/.exec(part);
      if (portMatch && !part.startsWith("[")) {
        return { host: normalizeHost(portMatch[1]), scheme: null, port: portMatch[2] };
      }
      return { host: normalizeHost(part), scheme: null, port: null };
    })
    .filter((entry) => entry.host.length > 0);
}

export function automationAllowlist(): AutomationAllowlistEntry[] {
  return parseAutomationAllowlist(optionalEnv("AUTOMATION_ALLOWED_DOMAINS", ""));
}

function normalizeHost(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
}

function parseIpv4(host: string): number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return octets.every((o) => o >= 0 && o <= 255) ? octets : null;
}

function isPrivateIpv4(octets: number[]): boolean {
  const [a, b] = octets;
  return (
    a === 0 || // 0.0.0.0/8 "esta red"
    a === 10 || // privada
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64/10
    (a === 169 && b === 254) || // link-local, incluye metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) || // privada
    (a === 192 && b === 0) || // 192.0.0/24 y TEST-NET-1 192.0.2/24
    (a === 192 && b === 88) || // 192.88.99/24 (6to4 relay, deprecado)
    (a === 192 && b === 168) || // privada
    (a === 198 && (b === 18 || b === 19)) || // benchmarking 198.18/15
    (a === 198 && b === 51) || // TEST-NET-2
    (a === 203 && b === 0) || // TEST-NET-3 203.0.113/24
    a >= 224 // multicast y reservado
  );
}

function isPrivateIpv6(host: string): boolean {
  const normalized = host.toLowerCase();
  if (normalized === "::" || normalized === "::1") return true;
  // IPv4 mapeada ::ffff:a.b.c.d (la URL la normaliza a hex ::ffff:7f00:1).
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(normalized);
  if (mapped) {
    const hi = parseInt(mapped[1], 16);
    const lo = parseInt(mapped[2], 16);
    return isPrivateIpv4([hi >> 8, hi & 0xff, lo >> 8, lo & 0xff]);
  }
  const firstHextet = parseInt(normalized.split(":")[0] || "0", 16);
  return (
    (firstHextet & 0xfe00) === 0xfc00 || // fc00::/7 unique-local
    (firstHextet & 0xffc0) === 0xfe80 || // fe80::/10 link-local
    (firstHextet & 0xff00) === 0xff00 || // ff00::/8 multicast
    normalized.startsWith("2001:db8:") // documentación
  );
}

// Host que nunca debería recibir tráfico saliente salvo declaración exacta.
export function isInternalHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    host === "metadata"
  ) {
    return true;
  }
  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);
  if (host.includes(":")) return isPrivateIpv6(host);
  return false;
}

function isMetadataHost(hostname: string): boolean {
  const host = normalizeHost(hostname);
  return host === "169.254.169.254" || host === "metadata.google.internal" || host === "metadata";
}

export function validateAutomationUrl(
  rawUrl: string,
  allowlist: AutomationAllowlistEntry[],
  production: boolean,
): AutomationUrlCheck {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "La URL de automatización debe ser una URL absoluta válida" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "La URL de automatización debe usar http o https" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "La URL de automatización no debe llevar credenciales" };
  }
  const host = normalizeHost(parsed.hostname);
  if (!host) {
    return { ok: false, error: "La URL de automatización debe ser una URL absoluta válida" };
  }

  if (allowlist.length === 0) {
    if (production) {
      return {
        ok: false,
        error:
          "La automatización está deshabilitada: falta configurar AUTOMATION_ALLOWED_DOMAINS en el servidor",
      };
    }
    if (isMetadataHost(host)) {
      return { ok: false, error: "La URL de automatización apunta a un host interno no permitido" };
    }
    return { ok: true };
  }

  const internal = isInternalHost(host);
  const match = allowlist.find((entry) => {
    const hostMatches = internal
      ? entry.host === host
      : entry.host === host || host.endsWith(`.${entry.host}`);
    if (!hostMatches) return false;
    if (entry.port !== null && entry.port !== (parsed.port || defaultPort(parsed.protocol))) {
      return false;
    }
    return true;
  });
  if (!match) {
    return {
      ok: false,
      error: internal
        ? "La URL de automatización apunta a un host interno no declarado en AUTOMATION_ALLOWED_DOMAINS"
        : "El dominio de la URL de automatización no está permitido",
    };
  }
  // https siempre, salvo que la entrada que coincide declare http://
  // explícito (red interna declarada por el operador).
  if (parsed.protocol === "http:" && match.scheme !== "http:") {
    return {
      ok: false,
      error:
        "La URL de automatización debe usar HTTPS (http solo si el host interno se declara como http://host en AUTOMATION_ALLOWED_DOMAINS)",
    };
  }
  return { ok: true };
}

function defaultPort(protocol: string): string {
  return protocol === "https:" ? "443" : "80";
}

// Chequeo con la configuración real del entorno (controller y envío).
export function checkAutomationUrl(rawUrl: string): AutomationUrlCheck {
  return validateAutomationUrl(rawUrl, automationAllowlist(), isProduction());
}
