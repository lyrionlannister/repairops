import type { Me } from "../../../identity/auth/types/me";

export interface RegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  // Token del widget Turnstile (OWASP M7); solo va si el build trae
  // VITE_TURNSTILE_SITE_KEY y el widget ya resolvió.
  turnstileToken?: string;
}

export interface RegisterResponse {
  message: string;
  // Igual que login: ya trae roles/permisos/subscriptionStatus, no un User a
  // secas -- evita el parpadeo de "Sin acceso" en /home mientras useAuthGuard
  // refresca desde /auth/users/me.
  user: Me;
}
