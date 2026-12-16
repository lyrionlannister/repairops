import { Router } from "express";
import { PlatformController } from "../controllers/platform.controller.js";
import type { MfaController } from "../../../identity/auth/controllers/mfa.controller.js";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePlatformPermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";

// Gestión de tenants por el platform-admin: es el alta de talleres cuando
// REGISTRATION_MODE es `closed`, y las invitaciones cuando es `invite`.
export const createPlatformRouter = (controller: PlatformController, mfaController: MfaController): Router => {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  router.post(
    "/tenants",
    requirePlatformPermission("platform.tenants.manage"),
    controller.createTenant,
  );
  router.post(
    "/invitations",
    requirePlatformPermission("platform.tenants.manage"),
    controller.createInvitation,
  );
  // Reset MFA de cualquier usuario (típico: un owner que perdió su
  // dispositivo); el parámetro es el publicId, sin traducir entre tenants.
  router.post(
    "/users/:id/mfa/reset",
    requirePlatformPermission("platform.tenants.manage"),
    mfaController.resetByPlatformAdmin,
  );
  router.get(
    "/invitations",
    requirePlatformPermission("platform.tenants.read"),
    controller.listInvitations,
  );
  return router;
};
