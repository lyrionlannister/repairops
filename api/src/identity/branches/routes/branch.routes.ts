import { Router } from "express";
import { BranchController } from "../controllers/branch.controller.js";
import { authMiddleware } from "../../auth/middlewares/auth.middleware.js";
import { authenticatedOnly, requirePermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { publicIdParam } from "../../../core/http/public-id/public-id-request.js";

export const createBranchRouter = (controller: BranchController): Router => {
  const router = Router();
  router.param("id", publicIdParam("branches"));
  router.use(authMiddleware, tenantMiddleware);
  // Sin permiso a propósito: el shell necesita la sucursal de trabajo de cualquier rol, y
  // BranchService.getAll ya limita al personal a sus propias sucursales.
  router.get("/", authenticatedOnly, controller.getAll);
  router.get("/:id", requirePermission("branches.read"), controller.getById);
  router.post("/", requirePermission("branches.manage"), controller.create);
  router.patch("/:id", requirePermission("branches.manage"), controller.update);
  router.patch("/:id/active", requirePermission("branches.manage"), controller.setActive);
  router.get("/:id/discount-caps", requirePermission("branches.manage", "sales.create"), controller.getDiscountCaps);
  router.put("/:id/discount-caps", requirePermission("branches.manage"), controller.replaceDiscountCaps);
  return router;
};
