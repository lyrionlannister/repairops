import { logger } from "../../../core/logging/logger.js";
import { isProduction, turnstileSecretKey } from "../../../core/config/env.js";
import { BusinessError } from "../../../core/http/business-error.js";

// Verificación server-side del captcha Turnstile (OWASP M7). Mismo criterio
// que resend.client.ts / stripe.client.ts: funciones planas consumidas solo
// por AuthService. Sin TURNSTILE_SECRET_KEY no hay captcha y esto es un
// no-op (en producción sin claves, registrationMode() cae a `invite`).
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SITEVERIFY_TIMEOUT_MS = 5_000;

interface SiteverifyResponse {
  success?: boolean;
  "error-codes"?: string[];
}

export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp?: string,
): Promise<void> {
  const secret = turnstileSecretKey();
  if (!secret) return;

  if (!token?.trim()) {
    throw new BusinessError("Completa la verificación de seguridad para continuar.", 400);
  }

  const body = new URLSearchParams({ secret, response: token.trim() });
  if (remoteIp) body.set("remoteip", remoteIp);

  let result: SiteverifyResponse;
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`siteverify respondió ${response.status}`);
    result = (await response.json()) as SiteverifyResponse;
  } catch (error) {
    // Fail-closed en producción: si Turnstile no responde, no se deja pasar
    // sin verificar (eso convertiría una caída de Cloudflare en registro
    // abierto sin captcha). Fuera de producción se deja pasar con aviso
    // para no frenar el trabajo local si no hay red.
    if (isProduction()) {
      logger.error("[auth] Turnstile siteverify no respondió", error);
      throw new BusinessError(
        "No pudimos completar la verificación de seguridad. Intenta de nuevo en unos minutos.",
        503,
      );
    }
    logger.warn("[auth] Turnstile siteverify no respondió (fuera de producción, se deja pasar)", error);
    return;
  }

  if (result.success !== true) {
    throw new BusinessError("La verificación de seguridad no es válida. Intenta de nuevo.", 400);
  }
}
