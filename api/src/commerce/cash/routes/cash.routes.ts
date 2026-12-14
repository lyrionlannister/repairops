import { Router } from "express";
import { CashController } from "../controllers/cash.controller.js";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";
import { publicIdParam } from "../../../core/http/public-id/public-id-request.js";


export const createCashRouter = (controller: CashController): Router => {
  const router = Router();
  router.param("id", publicIdParam("cash_sessions"));
  router.use(authMiddleware, tenantMiddleware);

  router.get("/sessions", requirePermission("cash.read"), controller.getAllSessions);
  router.get("/cuts", requirePermission("cash.authorize-variance"), controller.getCuts);
  router.get("/cuts/last", requirePermission("cash.read"), controller.getLastCut);
  router.get("/cuts/variance-stats", requirePermission("cash.authorize-variance"), controller.getVarianceStats);
  router.get("/cuts/:id", requirePermission("cash.read"), controller.getCut);
  router.get("/cuts/:id/pdf", requirePermission("cash.read"), controller.getCutPdf);
  // Vender, devolver, apartar y entregar mandan el id de la sesión abierta: quien cobra
  // necesita leerla aunque su rol no vea la pantalla de caja.
  router.get(
    "/sessions/open",
    requirePermission(
      "cash.read",
      "sales.create",
      "returns.create",
      "layaways.write",
      "repair-notes.deliver",
      "repair-notes.deliver.own",
    ),
    controller.getOpenSession,
  );
  router.get("/sessions/:id", requirePermission("cash.read"), controller.getSessionById);
  router.post("/sessions", requirePermission("cash.operate"), controller.openSession);
  router.post("/sessions/:id/close", requirePermission("cash.operate"), controller.closeSession);
  router.get("/sessions/:id/movements", requirePermission("cash.read"), controller.getMovements);
  router.post("/sessions/:id/movements", requirePermission("cash.operate"), controller.registerMovement);
  router.get("/sessions/:id/summary", requirePermission("cash.read"), controller.getSummary);

  return router;
};
