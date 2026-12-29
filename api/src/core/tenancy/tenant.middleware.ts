import { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../../identity/auth/middlewares/auth.middleware.js";
import {
  effectivePermissionsFromSets,
  isSystemRoleKey,
  toPermissions,
} from "../../identity/authz/permissions.js";
import { identifyRequest } from "../http/request-context.js";
import { logger } from "../logging/logger.js";
import { rememberTenantPublicId } from "./tenant-public-ids.js";
import { runWithTenant, type BranchScope } from "./tenant-context.js";
import { preparedQuery } from "../database/prepared-query.js";
import { mfaRequiredForPrivileged } from "../config/env.js";
import { container } from "tsyringe";
import { PresenceService } from "../../identity/auth/services/presence.service.js";
import { publicIdResponses } from "../http/public-id/public-id-response.js";
import {
  PublicIdNotFoundError,
  resolveRequestPublicIds,
} from "../http/public-id/public-id-request.js";
import { UUID } from "../http/public-id/public-id-metadata.js";

// El JWT dura 15 min: si roles, flag de plataforma o estado activo se tomaran del token,
// desactivar o cambiar los roles de alguien no surtiría efecto hasta que expirara.
export interface Access {
  id: string;
  tenantId: string;
  // PublicIds de los roles del usuario en este tenant (roles por tenant).
  roles: string[];
  // Claves de sistema de esos roles (null en roles propios): lo que aún se
  // decide por clave fija, como los topes de descuento por rol.
  systemRoleKeys: string[];
  // ¿Tiene el rol owner del tenant? Solo el owner ve todas las sucursales;
  // un rol personalizado con los 57 permisos sigue limitado a su sucursal.
  isOwner: boolean;
  // Permisos ya resueltos: la unión de los permisos de sus roles en este tenant.
  permissions: string[];
  isPlatformAdmin: boolean;
  subscriptionStatus: string | null;
  emailVerified: boolean;
  mfaEnrolled: boolean;
}

// El JWT solo trae public_ids (usuario y tenant): aqui se resuelven a los ids internos,
// y el usuario tiene que pertenecer a ese tenant. Tambien la usa ChatRealtimeService
// para autenticar el handshake del socket con el mismo criterio que el HTTP normal.
export async function loadAccess(
  tenantPublicId: string,
  userPublicId: string,
): Promise<Access | null> {
  if (!UUID.test(userPublicId) || !UUID.test(tenantPublicId)) return null;
  const rows = await preparedQuery<Access>(
    `SELECT u.id::text AS "id", u.tenant_id::text AS "tenantId", u.es_platform_admin AS "isPlatformAdmin",
            s.status AS "subscriptionStatus",
            (u.email_verificado_en IS NOT NULL) AS "emailVerified",
            EXISTS (SELECT 1 FROM user_mfa m WHERE m.user_id = u.id AND m.enrolled_at IS NOT NULL) AS "mfaEnrolled",
            COALESCE(array_agg(DISTINCT r.public_id::text) FILTER (WHERE r.public_id IS NOT NULL), '{}') AS "roles",
            COALESCE(array_agg(DISTINCT r.clave_sistema) FILTER (WHERE r.clave_sistema IS NOT NULL), '{}') AS "systemRoleKeys",
            COALESCE(bool_or(r.clave_sistema = 'owner'), false) AS "isOwner",
            COALESCE(array_agg(DISTINCT rp.permission) FILTER (WHERE rp.permission IS NOT NULL), '{}') AS "permissions"
     FROM usuarios u
     JOIN tenants t ON t.id = u.tenant_id
     LEFT JOIN user_roles ur ON ur.user_id = u.id AND ur.tenant_id = u.tenant_id
     LEFT JOIN roles r ON r.id = ur.role_id AND r.tenant_id = u.tenant_id
     LEFT JOIN role_permissions rp ON rp.role_id = r.id
     LEFT JOIN subscriptions s ON s.tenant_id = t.id
     WHERE u.public_id = $1 AND t.public_id = $2 AND u.activo = true
     GROUP BY u.id, s.status, u.email_verificado_en`,
    [userPublicId, tenantPublicId],
  );
  return rows[0] ?? null;
}

// Un taller con pago rechazado o cancelado sigue autenticado (necesita serlo
// para arreglar su pago), pero nada de la app salvo su propia sesión y la
// pantalla de planes -- /billing/select-plan pide a pagos el plan y su cobro
// (BillingCommandsService.selectPlan) sin importar el estado actual de la suscripción.
const BLOCKING_STATUSES = new Set(["past_due", "canceled"]);
const SUBSCRIPTION_RECOVERY_BASE_URLS = new Set([
  "/api/v1/auth",
  "/api/v1/billing",
  "/api/v1/billing/wompi",
]);

// A diferencia del bloqueo de suscripción, acá /billing NO es ruta de
// recuperación: el plan se elige después de verificar correo, no antes
// (ver AuthService.register / issueEmailVerification).
const EMAIL_VERIFICATION_RECOVERY_BASE_URLS = new Set(["/api/v1/auth"]);

// Gate de enrolamiento MFA (OWASP A4): con la obligatoriedad activa, un
// owner/platform-admin sin enrolar solo puede llegar a su perfil, a las
// rutas de MFA y a cerrar sesión -- nada del resto de la app, ni siquiera
// con una sesión emitida antes de desplegar esto o recién registrado. La
// allowlist es por ruta exacta dentro de /api/v1/auth (req.path ya viene
// sin el prefijo de montaje): el resto de /auth (empleados, roles) también
// queda bloqueado hasta enrolar.
const MFA_ENROLLMENT_ALLOWED_PATHS = new Set(["/users/me", "/logout", "/resend-verification"]);

export function isMfaEnrollmentBlocked(
  access: Pick<Access, "isOwner" | "isPlatformAdmin" | "mfaEnrolled">,
  baseUrl: string,
  path: string,
): boolean {
  if (!mfaRequiredForPrivileged()) return false;
  if (!access.isOwner && !access.isPlatformAdmin) return false;
  if (access.mfaEnrolled) return false;
  if (baseUrl === "/api/v1/auth" && (MFA_ENROLLMENT_ALLOWED_PATHS.has(path) || path.startsWith("/mfa/"))) {
    return false;
  }
  return true;
}

export function isEmailVerificationBlocked(emailVerified: boolean, baseUrl: string): boolean {
  return !emailVerified && !EMAIL_VERIFICATION_RECOVERY_BASE_URLS.has(baseUrl);
}

// Exportadas sueltas (no un objeto) para probarlas sin levantar Express/DI --
// la decisión en sí es pura, lo único que necesita el middleware real es Access.
export function isSubscriptionBlocked(status: string | null, baseUrl: string): boolean {
  return (
    status !== null &&
    BLOCKING_STATUSES.has(status) &&
    !SUBSCRIPTION_RECOVERY_BASE_URLS.has(baseUrl)
  );
}

export function subscriptionBlockedMessage(status: string): string {
  return status === "canceled"
    ? "Tu suscripción fue cancelada. Elige un plan para seguir usando RepairOps."
    : "Tu pago no se pudo procesar. Actualiza tu método de pago para seguir usando RepairOps.";
}

// Sucursales del personal (no owner): se leen de la base en cada petición porque las
// asignaciones cambian en caliente y el JWT no las lleva. Solo cuentan las activas.
async function loadBranchScope(tenantId: string, userId: string): Promise<BranchScope> {
  const rows = await preparedQuery<{ branchId: string; isPrimary: boolean }>(
    `SELECT ub.branch_id::text AS "branchId", ub.is_primary AS "isPrimary"
     FROM user_branches ub JOIN branches b ON b.id = ub.branch_id AND b.tenant_id = ub.tenant_id
     WHERE ub.tenant_id = $1 AND ub.user_id = $2 AND b.activa = true`,
    [tenantId, userId],
  );
  const primaryId = rows.find((row) => row.isPrimary)?.branchId ?? null;
  return {
    readIds: primaryId ? [primaryId] : [],
    writeIds: rows.map((row) => row.branchId),
    primaryId,
  };
}

// Va siempre despues de authMiddleware: ese ya puso los public_ids de usuario y tenant
// desde el JWT. Este middleware propaga ese tenant, sus permisos (y, si el usuario no es owner, su alcance
// de sucursales) al AsyncLocalStorage para que los TenantScopedDao de todo el resto de
// la cadena lo vean. El owner accede a todas las sucursales y no lleva alcance.
export const tenantMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const user = req.user;

  if (!user?.tenantPublicId) {
    res.status(401).json({ error: "No autenticado" });
    return;
  }

  try {
    const access = await loadAccess(user.tenantPublicId, user.publicId);
    if (!access) {
      res.status(401).json({ error: "No autenticado" });
      return;
    }
    rememberTenantPublicId(access.tenantId, user.tenantPublicId);
    identifyRequest(user.tenantPublicId, user.publicId);
    if (isEmailVerificationBlocked(access.emailVerified, req.baseUrl)) {
      res.status(403).json({
        error: "Verifica tu correo para continuar.",
        code: "email_unverified",
      });
      return;
    }
    if (isMfaEnrollmentBlocked(access, req.baseUrl, req.path)) {
      res.status(403).json({
        error: "Activa la verificación en dos pasos para continuar.",
        code: "mfa_enrollment_required",
      });
      return;
    }
    if (isSubscriptionBlocked(access.subscriptionStatus, req.baseUrl)) {
      res.status(402).json({
        error: subscriptionBlockedMessage(access.subscriptionStatus!),
        code: "subscription_blocked",
        status: access.subscriptionStatus,
      });
      return;
    }
    const permissions = effectivePermissionsFromSets(
      [toPermissions(access.permissions)],
      access.isPlatformAdmin,
    );
    user.id = access.id;
    user.tenantId = access.tenantId;
    const tenantId = access.tenantId;
    user.roles = access.roles;
    user.systemRoleKeys = access.systemRoleKeys.filter(isSystemRoleKey);
    user.isPlatformAdmin = access.isPlatformAdmin;
    user.permissions = permissions;
    const branch = access.isOwner ? null : await loadBranchScope(tenantId, user.id);
    await runWithTenant(
      tenantId,
      async () => {
        container
          .resolve(PresenceService)
          .touch(user.id)
          .catch((error) => logger.debug("No se pudo actualizar la presencia", error));
        try {
          await resolveRequestPublicIds(req);
        } catch (error) {
          if (!(error instanceof PublicIdNotFoundError)) throw error;
          res.status(404).json({ error: error.message });
          return;
        }
        publicIdResponses(req, res, next);
      },
      branch,
      {
        userId: user.id,
        roles: access.roles,
        permissions,
        isOwner: access.isOwner,
        isPlatformAdmin: access.isPlatformAdmin,
      },
    );
  } catch (error) {
    next(error);
  }
};
