import type { User } from "../entities/user.entity.js";
import type { Permission } from "../../authz/permissions.js";
import type { SubscriptionStatus } from "../../../app_platform/billing/entities/subscription.entity.js";

export interface ValidationIssue {
  constraints?: Record<string, string>;
}

// roles: publicIds de los roles del tenant (ya no claves fijas en codigo).
export type PublicUser = Omit<User, "password"> & { roles: string[] };
export type SessionUser = PublicUser & {
  isOwner: boolean;
  permissions: Permission[];
  subscriptionStatus: SubscriptionStatus;
  mfaEnrolled: boolean;
  // Privilegiado (owner/platform-admin) sin enrolar con la obligatoriedad
  // activa: el front lo lleva a enrolar y tenantMiddleware bloquea el resto.
  mfaEnrollmentRequired: boolean;
};

// Resultado del login: sesión completa, o segundo paso MFA pendiente con un
// token intermedio de alcance limitado (sin cookies de sesión todavía).
export type LoginResult =
  | { user: SessionUser; token: string; refreshToken: string }
  | { mfaRequired: true; challengeToken: string };
