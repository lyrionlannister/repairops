import { Router } from "express";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePlatformPermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { WhatsappPlatformAccountController } from "../controllers/whatsapp-platform-account.controller.js";

export function createWhatsappPlatformAccountRouter(
  controller: WhatsappPlatformAccountController,
): Router {
  const router = Router();
  router.use(
    authMiddleware,
    tenantMiddleware,
    requirePlatformPermission("platform.integrations.manage"),
  );
  router.get("/", controller.get);
  router.put("/", controller.update);
  return router;
}
