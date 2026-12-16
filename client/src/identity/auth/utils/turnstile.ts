// Site key pública del widget Turnstile (OWASP M7), horneada en el build.
// La secret key pareja vive solo en la API (TURNSTILE_SECRET_KEY). Sin site
// key no hay widget: desarrollo sin captcha, y en producción sin claves la
// API cae a registro por invitación.
export const TURNSTILE_SITE_KEY: string | undefined =
  import.meta.env.VITE_TURNSTILE_SITE_KEY || undefined;
