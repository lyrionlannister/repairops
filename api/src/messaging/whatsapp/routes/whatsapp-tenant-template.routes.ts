import express, { Router } from "express";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { publicIdParam } from "../../../core/http/public-id/public-id-request.js";
import { WhatsappTenantTemplateController } from "../controllers/whatsapp-tenant-template.controller.js";

export function createWhatsappTenantTemplateRouter(controller: WhatsappTenantTemplateController): Router {
  const router = Router();
  router.param("id", publicIdParam("whatsapp_template_catalog_entries"));
  router.use(authMiddleware, tenantMiddleware);
  router.get("/", requirePermission("whatsapp.read"), controller.list);
  router.get("/importable", requirePermission("whatsapp.manage"), controller.listImportable);
  router.post("/", requirePermission("whatsapp.manage"), controller.create);
  router.post("/import", requirePermission("whatsapp.manage"), controller.import);
  router.post("/resync", requirePermission("whatsapp.manage"), controller.resync);
  router.post(
    "/header-media",
    requirePermission("whatsapp.manage"),
    express.raw({ type: "*/*", limit: "16mb" }),
    controller.uploadHeader,
  );
  router.patch("/:id", requirePermission("whatsapp.manage"), controller.update);
  router.delete("/:id", requirePermission("whatsapp.manage"), controller.remove);
  return router;
}
