import express, { Router } from "express";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePlatformPermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { publicIdParam } from "../../../core/http/public-id/public-id-request.js";
import { WhatsappPlatformTemplateController } from "../controllers/whatsapp-platform-template.controller.js";

export function createWhatsappPlatformTemplateRouter(controller: WhatsappPlatformTemplateController): Router {
  const router = Router();
  router.param("id", publicIdParam("whatsapp_template_catalog_entries"));
  router.use(authMiddleware, tenantMiddleware, requirePlatformPermission("platform.templates.manage"));
  router.get("/", controller.list);
  router.post("/", controller.create);
  router.post("/resync", controller.resync);
  router.post("/header-media", express.raw({ type: "*/*", limit: "16mb" }), controller.uploadHeader);
  router.patch("/:id", controller.update);
  router.delete("/:id", controller.remove);
  return router;
}
