import { Router } from "express";
import { LocalController } from "../controllers/local.controller.js";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { authenticatedOnly, requirePermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";

export const createLocalRouter = (controller: LocalController): Router => {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  // Sin permiso a propósito: moneda, impuesto y formato de ticket los necesita cualquier rol.
  router.get("/", authenticatedOnly, controller.get);
  // Cambiar la configuracion del local es solo del owner; leerla (folios, moneda, color) la necesita todo el personal.
  router.patch("/", requirePermission("local.manage"), controller.update);
  return router;
};
