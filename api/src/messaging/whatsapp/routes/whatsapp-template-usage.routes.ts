import { Router } from "express";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { WhatsappTemplateUsageController } from "../controllers/whatsapp-template-usage.controller.js";

export function createWhatsappTemplateUsageRouter(controller: WhatsappTemplateUsageController): Router {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  router.get("/", requirePermission("whatsapp.read"), controller.list);
  router.put("/:event", requirePermission("whatsapp.manage"), controller.set);
  router.delete("/:event", requirePermission("whatsapp.manage"), controller.remove);
  return router;
}
