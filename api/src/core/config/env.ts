// Unico lugar de todo api/src que lee process.env directamente. Cualquier
// variable de entorno nueva se agrega aqui, nunca con process.env suelto en
// otro archivo -- asi queda un solo lugar para ver que variables existen y
// cuales son opcionales vs obligatorias.
export function env(name: string): string | undefined {
  return process.env[name];
}

export function requiredEnv(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

export function optionalEnv(name: string, fallback: string): string {
  return env(name) ?? fallback;
}

export function optionalEnvNumber(name: string, fallback: number): number {
  const raw = env(name);
  return raw ? Number(raw) : fallback;
}

// Captcha Turnstile (OWASP M7): con TURNSTILE_SECRET_KEY configurada, el
// registro y el login exigen un token válido verificado server-side contra
// siteverify (ver identity/auth/clients/turnstile.client.ts). La site key
// pública vive en el cliente como VITE_TURNSTILE_SITE_KEY. Sin secret no hay
// captcha: en desarrollo no estorba, y en producción registrationMode()
// compensa cayendo a `invite` (abajo).
export function turnstileSecretKey(): string | undefined {
  const value = env("TURNSTILE_SECRET_KEY")?.trim();
  return value ? value : undefined;
}

// Modo de registro de tenants nuevos. `open` (autoservicio): cada taller se
// registra solo; el abuso se controla con rate limiting en POST /register,
// verificación de correo (Resend) y captcha Turnstile. `closed`:
// POST /register rechaza y solo el platform-admin crea tenants (o
// invitaciones). `invite`: el registro exige un token de invitación de un
// solo uso.
//
// Default sin REGISTRATION_MODE explícita (OWASP M7): en desarrollo `open`;
// en producción `open` solo si hay captcha configurado -- sin
// TURNSTILE_SECRET_KEY el registro abierto quedaría desprotegido, así que
// cae a `invite`. Poner REGISTRATION_MODE=open a mano en producción sin
// captcha es decisión explícita del operador y se respeta.
export type RegistrationMode = "open" | "closed" | "invite";

export function registrationMode(): RegistrationMode {
  const configured = env("REGISTRATION_MODE")?.trim().toLowerCase();
  if (configured) {
    if (configured === "open" || configured === "closed" || configured === "invite") {
      return configured;
    }
    throw new Error(`REGISTRATION_MODE inválido: ${configured} (open|closed|invite)`);
  }
  if (isProduction() && !turnstileSecretKey()) return "invite";
  return "open";
}

export function isProduction(): boolean {
  return env("NODE_ENV") === "production";
}

// MFA TOTP obligatorio para cuentas privilegiadas (owner y platform-admin,
// OWASP A4). Sin la variable: obligatorio en producción, opcional en
// desarrollo/tests para no frenar el trabajo local. MFA_REQUIRED_FOR_PRIVILEGED
// =true|false fuerza el comportamiento en cualquier entorno.
export function mfaRequiredForPrivileged(): boolean {
  const raw = env("MFA_REQUIRED_FOR_PRIVILEGED")?.toLowerCase();
  if (raw === undefined || raw === "") return isProduction();
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  throw new Error(`MFA_REQUIRED_FOR_PRIVILEGED inválido: ${raw} (true|false)`);
}

// Token interno de n8n (OWASP M1): cada taller tiene el suyo (tabla
// tenant_n8n_tokens) y el tenant se deriva del token, no del header. El
// secreto global N8N_INTERNAL_TOKEN de los workflows viejos solo sigue
// válido si N8N_LEGACY_GLOBAL_TOKEN=true explícito (ventana de migración:
// generar el token por tenant, actualizar los workflows y apagarlo).
// Apagado por defecto en todo entorno, producción incluida.
export function n8nLegacyGlobalTokenEnabled(): boolean {
  const raw = env("N8N_LEGACY_GLOBAL_TOKEN")?.toLowerCase();
  if (raw === undefined || raw === "" || raw === "false" || raw === "0") return false;
  if (raw === "true" || raw === "1") return true;
  throw new Error(`N8N_LEGACY_GLOBAL_TOKEN inválido: ${raw} (true|false)`);
}

// Orígenes CORS (OWASP B2): CORS_ALLOWED_ORIGINS es una lista separada por
// comas de orígenes exactos (https://app.ejemplo.com, sin ruta). Sin la
// variable: fuera de producción quedan los orígenes de desarrollo de
// siempre (Vite en :4300 y el host local); en producción la lista queda
// vacía, o sea solo mismo origen (el cliente de producción llama a /api/v1
// relativo, no necesita CORS) hasta que el operador declare los dominios
// reales de cada país. La misma lista autoriza el Origin de los sockets.
const DEV_CORS_ORIGINS = ["http://localhost:4300"];

export function parseCorsAllowedOrigins(
  raw: string | undefined,
  production: boolean,
): string[] {
  const configured = (raw ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configured.length === 0) return production ? [] : [...DEV_CORS_ORIGINS];
  return configured.map((origin) => {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ALLOWED_ORIGINS inválido: ${origin} no es un origen válido`);
    }
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error(
        `CORS_ALLOWED_ORIGINS inválido: ${origin} debe ser un origen http(s) sin ruta ni credenciales`,
      );
    }
    return parsed.origin;
  });
}

export function corsAllowedOrigins(): string[] {
  return parseCorsAllowedOrigins(env("CORS_ALLOWED_ORIGINS"), isProduction());
}

/** Conexiones con los servicios de pagos, facturación y catálogo. */
export interface BillingEnv {
  paymentsApiUrl: string;
  paymentsApiKey: string;
  paymentsRabbitUrl: string;
  invoicingRabbitUrl: string;
  catalogApiUrl: string;
  catalogApiKey: string;
  catalogRabbitUrl: string;
  /** Minutos entre fotos completas del catálogo. */
  catalogSnapshotMinutes: number;
}

/**
 * Lee la configuración de cobro.
 *
 * @throws {Error} Si falta una variable obligatoria o
 * `CATALOG_SNAPSHOT_MINUTES` no es un entero entre 1 y 1440. El mensaje nombra la
 * variable.
 */
export function billingEnv(): BillingEnv {
  const catalogSnapshotMinutes = optionalEnvNumber("CATALOG_SNAPSHOT_MINUTES", 15);
  if (!Number.isInteger(catalogSnapshotMinutes) || catalogSnapshotMinutes <= 0 || catalogSnapshotMinutes > 1440) {
    throw new Error("CATALOG_SNAPSHOT_MINUTES inválido: debe ser un entero entre 1 y 1440");
  }
  return {
    paymentsApiUrl: requiredEnv("PAYMENTS_API_URL"),
    paymentsApiKey: requiredEnv("PAYMENTS_API_KEY"),
    paymentsRabbitUrl: requiredEnv("PAYMENTS_RABBITMQ_URL"),
    invoicingRabbitUrl: requiredEnv("INVOICING_RABBITMQ_URL"),
    catalogApiUrl: requiredEnv("CATALOG_API_URL"),
    catalogApiKey: requiredEnv("CATALOG_API_KEY"),
    catalogRabbitUrl: requiredEnv("CATALOG_RABBITMQ_URL"),
    catalogSnapshotMinutes,
  };
}

/** Indica si `billingEnv` puede leer la configuración completa. No lanza. */
export function billingConfigured(): boolean {
  try {
    billingEnv();
    return true;
  } catch {
    return false;
  }
}
