export const AUTH_MESSAGES = {
  REGISTER_SUCCESS: "Usuario registrado exitosamente",
  LOGIN_SUCCESS: "Sesión iniciada exitosamente",
  LOGOUT_SUCCESS: "Sesión cerrada",
  REGISTER_ERROR: "Error en el registro",
  LOGIN_ERROR: "Error al iniciar sesión",
} as const;

// httpOnly + secure + sameSite=strict: el token nunca es legible por JS (ni
// con XSS), y al ser api.kaltra.local y app.kaltra.local mismo site (misma
// eTLD+1), sameSite=strict igual viaja en el fetch cross-subdomain.
export const ACCESS_TOKEN_COOKIE = "accessToken";
export const ACCESS_TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
} as const;
// El access token dura 15 minutos: si se roba, expira solo. La sesión se
// renueva con el refresh token (POST /auth/refresh) sin pedir la contraseña.
export const ACCESS_TOKEN_MAX_AGE_MS = 15 * 60 * 1000;

// Refresh token: 7 días, con rotación en cada uso y revocación en servidor.
// `path` restringe la cookie a las rutas de auth, así no viaja en cada
// petición a la API.
export const REFRESH_TOKEN_COOKIE = "refreshToken";
export const REFRESH_TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/api/v1/auth",
} as const;
export const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Vida absoluta de la sesión (OWASP M2): la rotación renueva el refresh de
// 7 días, pero nunca más allá de 30 días desde el login original
// (session_started_at en refresh_tokens, conservado en cada rotación). Al
// pasar el límite, el refresh se rechaza y se revoca la familia: toca
// volver a iniciar sesión con contraseña (y MFA si aplica).
export const SESSION_ABSOLUTE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

// Código de verificación de correo: 1 hora, de un solo uso y atado al
// usuario (OWASP M4: se verifica con correo + código, no solo el código).
export const EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS = 60 * 60 * 1000;

// Intentos fallidos por código antes de quemarlo (OWASP M4): con 6 dígitos,
// 5 intentos por código emitido hacen inviable adivinarlo; el rate limit por
// IP queda como segunda barrera.
export const EMAIL_VERIFICATION_MAX_ATTEMPTS = 5;

// Enlace para restablecer contraseña: 1 hora, de un solo uso.
export const PASSWORD_RESET_TOKEN_MAX_AGE_MS = 60 * 60 * 1000;

// Token intermedio del login con MFA: tras la contraseña correcta y antes
// del código, solo sirve para POST /auth/mfa/verify-login (claim `purpose`;
// authMiddleware lo rechaza como access token). 5 minutos alcanzan para
// abrir la app autenticadora sin dejar una credencial útil dando vueltas.
export const MFA_CHALLENGE_PURPOSE = "mfa_login";
export const MFA_CHALLENGE_MAX_AGE = "5m";
