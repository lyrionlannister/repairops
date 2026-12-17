import rateLimit from "express-rate-limit";
import { optionalEnvNumber } from "../config/env.js";
import { RedisRateLimitStore } from "./redis-rate-limit-store.js";

export const LEGACY_WHATSAPP_PREFIX = "/api/v1/whatsapp-official";

// Límites por IP. La API vive detrás de un solo nginx (ver index.ts:
// trust proxy 1), así que req.ip es la IP real del cliente.
const TOO_MANY_REQUESTS = "Demasiadas peticiones, intenta de nuevo más tarde.";
const TOO_MANY_ATTEMPTS = "Demasiados intentos, intenta de nuevo más tarde.";

// Global: abuso general (fuerza bruta sobre rutas con JWT, scrapers).
// Los webhooks de Stripe/Meta quedan fuera de este límite y tienen el suyo
// propio, generoso (webhookRateLimit abajo, OWASP B6).
export const globalRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_GLOBAL_MAX", 1000),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_REQUESTS },
  skip: (req) =>
    req.path === "/api/v1/billing/webhook" ||
    req.path === "/api/v1/whatsapp/webhook" ||
    req.path === `${LEGACY_WHATSAPP_PREFIX}/webhook`,
});

// Login: 10 intentos por IP cada 15 minutos.
export const loginRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-login"),
  windowMs: 15 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_LOGIN_MAX", 10),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_ATTEMPTS },
});

// Registro: 5 intentos por IP cada hora.
export const registerRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-register"),
  windowMs: 60 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_REGISTER_MAX", 5),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_ATTEMPTS },
});

// Refresh: 30 por IP cada 15 minutos (varias pestañas pueden refrescar a la vez).
export const refreshRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-refresh"),
  windowMs: 15 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_REFRESH_MAX", 30),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_REQUESTS },
});

// Reenvío de verificación: cada intento manda un correo real -- 3 por IP
// cada hora, más agresivo que login/refresh.
export const resendVerificationRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-resend-verification"),
  windowMs: 60 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_RESEND_VERIFICATION_MAX", 3),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_ATTEMPTS },
});

// Verificar correo: el código es de 6 dígitos (1 en un millón), mucho menos
// entropía que un token opaco -- 10 intentos por IP cada 15 minutos para
// que probar todo el espacio por fuerza bruta no sea viable.
export const verifyEmailRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-verify-email"),
  windowMs: 15 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_VERIFY_EMAIL_MAX", 10),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_ATTEMPTS },
});

// Recuperar contraseña: cada solicitud manda un correo real.
export const passwordResetRequestRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-password-reset-request"),
  windowMs: 60 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_PASSWORD_RESET_MAX", 5),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_ATTEMPTS },
});

export const passwordResetRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-password-reset"),
  windowMs: 15 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_RESET_PASSWORD_MAX", 10),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_ATTEMPTS },
});

// Códigos MFA (verificar login, confirmar enrolamiento, desactivar,
// regenerar): 10 intentos por IP cada 15 minutos, además del bloqueo
// temporal por usuario tras fallos seguidos (MfaService).
export const mfaRateLimit = rateLimit({
  store: new RedisRateLimitStore("auth-mfa"),
  windowMs: 15 * 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_MFA_MAX", 10),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_ATTEMPTS },
});

// Webhooks de Stripe/Meta (OWASP B6): límite generoso por IP. Antes estaban
// exentos de todo límite y cualquiera podía inundarlos (la firma se
// verifica igual, pero el trabajo de parsear/verificar se hacía sin freno).
// El tope es alto a propósito: las IPs de Meta agregan mensajes de todos
// los talleres y Stripe reintenta entregas; 3000/min (50/s) no frena
// tráfico legítimo y sí corta una inundación.
export const webhookRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: optionalEnvNumber("RATE_LIMIT_WEBHOOK_MAX", 3000),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: TOO_MANY_REQUESTS },
});
