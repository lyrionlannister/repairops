import { Router } from "express";
import { LocalController } from "../controllers/local.controller.js";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { authenticatedOnly, requirePermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";

export const createLocalRouter = (controller: LocalController): Router => {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  // Sin permiso a propósito, pero la respuesta se recorta según el rol
  // (OWASP B7): sin local.manage no salen folios ni tope de caja.
  router.get("/", authenticatedOnly, controller.get);
  // Cambiar la configuración del local exige local.manage.
  router.patch("/", requirePermission("local.manage"), controller.update);
  return router;
};
