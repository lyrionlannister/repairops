import { Router } from "express";
import { RolesController } from "../controllers/roles.controller.js";
import { authMiddleware } from "../../auth/middlewares/auth.middleware.js";
import { requirePermission } from "../../authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { publicIdResponses } from "../../../core/http/public-id/public-id-response.js";
import { resolvePublicIdParam } from "../../../core/http/public-id/public-id-request.js";

export const createRolesRouter = (rolesController: RolesController): Router => {
  const router = Router();

  router.use(publicIdResponses);
  router.get(
    "/",
    authMiddleware,
    tenantMiddleware,
    requirePermission("roles.read"),
    rolesController.listRoles,
  );
  router.get(
    "/permissions",
    authMiddleware,
    tenantMiddleware,
    requirePermission("roles.read"),
    rolesController.listPermissions,
  );
  router.post(
    "/",
    authMiddleware,
    tenantMiddleware,
    requirePermission("roles.manage"),
    rolesController.createRole,
  );
  router.patch(
    "/:id",
    authMiddleware,
    tenantMiddleware,
    resolvePublicIdParam("roles"),
    requirePermission("roles.manage"),
    rolesController.updateRole,
  );
  router.delete(
    "/:id",
    authMiddleware,
    tenantMiddleware,
    resolvePublicIdParam("roles"),
    requirePermission("roles.manage"),
    rolesController.deleteRole,
  );

  return router;
};
