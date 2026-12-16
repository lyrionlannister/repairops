import type { Permission } from "./auth/permission";

export interface LoginPayload {
  email: string;
  password: string;
  // Token del widget Turnstile (OWASP M7); solo va si el build trae
  // VITE_TURNSTILE_SITE_KEY y el widget ya resolvió.
  turnstileToken?: string;
}

export interface LoginResponse {
  message: string;
  user: {
    id: string;
    tenantId: string;
    roles: string[];
    isOwner: boolean;
    permissions: Permission[];
    isPlatformAdmin: boolean;
    firstName: string;
    lastName: string;
    email: string;
    createdAt: string;
    updatedAt: string;
    subscriptionStatus: "incomplete" | "trialing" | "active" | "past_due" | "canceled";
    emailVerifiedAt: string | null;
    mfaEnrolled: boolean;
    mfaEnrollmentRequired: boolean;
  };
}

// Primer paso del login con MFA enrolado: todavía no hay sesión, el front
// pide el código y lo manda con este token intermedio.
export interface MfaChallengeResponse {
  mfaRequired: true;
  challengeToken: string;
}

export type LoginResult = LoginResponse | MfaChallengeResponse;
