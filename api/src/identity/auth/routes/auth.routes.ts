import { Router } from "express";
import { AuthController } from "../controllers/auth.controller.js";
import { PasswordResetController } from "../controllers/password-reset.controller.js";
import { MfaController } from "../controllers/mfa.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { authenticatedOnly, requirePermission } from "../../authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { publicIdResponses } from "../../../core/http/public-id/public-id-response.js";
import { resolvePublicIdParam } from "../../../core/http/public-id/public-id-request.js";
import {
  loginRateLimit,
  mfaRateLimit,
  passwordResetRateLimit,
  passwordResetRequestRateLimit,
  refreshRateLimit,
  registerRateLimit,
  resendVerificationRateLimit,
  verifyEmailRateLimit,
} from "../../../core/http/rate-limit.js";

export const createAuthRouter = (
  authController: AuthController,
  passwordResetController: PasswordResetController,
  mfaController: MfaController,
): Router => {
  const router = Router();

  // login y registro no pasan por tenantMiddleware, que es quien traduce las respuestas.
  router.use(publicIdResponses);
  router.post("/register", registerRateLimit, authController.register);
  router.post("/login", loginRateLimit, authController.login);
  // Segundo paso MFA: público porque todavía no hay sesión (el token
  // intermedio del body es la credencial, de alcance limitado).
  router.post("/mfa/verify-login", mfaRateLimit, authController.verifyMfaLogin);
  router.get(
    "/mfa/status",
    authMiddleware,
    tenantMiddleware,
    authenticatedOnly,
    mfaController.status,
  );
  router.post(
    "/mfa/enroll/start",
    authMiddleware,
    tenantMiddleware,
    authenticatedOnly,
    mfaController.beginEnrollment,
  );
  router.post(
    "/mfa/enroll/confirm",
    authMiddleware,
    tenantMiddleware,
    authenticatedOnly,
    mfaRateLimit,
    mfaController.confirmEnrollment,
  );
  router.post(
    "/mfa/disable",
    authMiddleware,
    tenantMiddleware,
    authenticatedOnly,
    mfaRateLimit,
    mfaController.disable,
  );
  router.post(
    "/mfa/recovery-codes/regenerate",
    authMiddleware,
    tenantMiddleware,
    authenticatedOnly,
    mfaRateLimit,
    mfaController.regenerateRecoveryCodes,
  );
  // Reset MFA de un empleado: users.manage abre la ruta y el servicio exige
  // además rol owner (nadie resetea el suyo ni el de otro owner por acá).
  router.post(
    "/users/:id/mfa/reset",
    authMiddleware,
    tenantMiddleware,
    resolvePublicIdParam("usuarios"),
    requirePermission("users.manage"),
    mfaController.resetForTenantUser,
  );
  router.post("/refresh", refreshRateLimit, authController.refresh);
  router.post("/logout", authController.logout);
  router.post(
    "/forgot-password",
    passwordResetRequestRateLimit,
    passwordResetController.requestReset,
  );
  router.post("/reset-password", passwordResetRateLimit, passwordResetController.resetPassword);
  // Público: se abre desde el correo, no siempre con la misma sesión que
  // registró (otro navegador/dispositivo) -- el tenant se resuelve del token.
  router.post("/verify-email", verifyEmailRateLimit, authController.verifyEmail);
  router.post(
    "/resend-verification",
    authMiddleware,
    tenantMiddleware,
    authenticatedOnly,
    resendVerificationRateLimit,
    authController.resendVerificationEmail,
  );
  router.get(
    "/users/me",
    authMiddleware,
    tenantMiddleware,
    authenticatedOnly,
    authController.getMe,
  );
  router.get(
    "/users",
    authMiddleware,
    tenantMiddleware,
    requirePermission("users.read"),
    authController.getUsers,
  );
  router.get(
    "/roles",
    authMiddleware,
    tenantMiddleware,
    requirePermission("users.read"),
    authController.listRoles,
  );
  router.patch(
    "/users/:id/toggle-status",
    authMiddleware,
    tenantMiddleware,
    resolvePublicIdParam("usuarios"),
    requirePermission("users.manage"),
    authController.toggleUserStatus,
  );
  router.patch(
    "/users/:id",
    authMiddleware,
    tenantMiddleware,
    resolvePublicIdParam("usuarios"),
    requirePermission("users.manage"),
    authController.updateEmployee,
  );
  router.get(
    "/employees",
    authMiddleware,
    tenantMiddleware,
    requirePermission("staff.list"),
    authController.listEmployees,
  );
  router.post(
    "/employees",
    authMiddleware,
    tenantMiddleware,
    requirePermission("users.manage"),
    authController.createEmployee,
  );

  return router;
};
