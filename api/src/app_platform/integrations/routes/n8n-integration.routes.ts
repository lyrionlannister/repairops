import { Router } from "express";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import {
  requirePermission,
  requirePlatformPermission,
} from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { N8nIntegrationController } from "../controllers/n8n-integration.controller.js";
import type { N8nTenantTokenController } from "../../../messaging/n8n/controllers/n8n-tenant-token.controller.js";

export function createN8nIntegrationRouter(
  controller: N8nIntegrationController,
  tokenController: N8nTenantTokenController,
): Router {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  // Config del editor de n8n: solo plataforma.
  router.get("/", requirePlatformPermission("platform.integrations.manage"), controller.getConfig);
  router.patch(
    "/",
    requirePlatformPermission("platform.integrations.manage"),
    controller.updateConfig,
  );
  // Token interno del taller (OWASP M1): la ruta exige local.manage y el
  // servicio además exige owner o platform-admin -- delegar local.manage no
  // alcanza para emitir una credencial que lee datos sin JWT.
  router.get("/tenant-token", requirePermission("local.manage"), tokenController.statusOwn);
  router.post("/tenant-token/rotate", requirePermission("local.manage"), tokenController.rotateOwn);
  return router;
}
