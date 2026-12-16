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

// Modo de registro de tenants nuevos. `open` (default, autoservicio): cada
// taller se registra solo; el abuso se controla con rate limiting en
// POST /register, verificación de correo (Resend) y captcha.
// `closed`: POST /register rechaza y solo el platform-admin crea tenants
// (o invitaciones). `invite`: el registro exige un token de invitación
// de un solo uso.
export type RegistrationMode = "open" | "closed" | "invite";

export function registrationMode(): RegistrationMode {
  const raw = (env("REGISTRATION_MODE") ?? "open").toLowerCase();
  if (raw === "open" || raw === "closed" || raw === "invite") return raw;
  throw new Error(`REGISTRATION_MODE inválido: ${raw} (open|closed|invite)`);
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
