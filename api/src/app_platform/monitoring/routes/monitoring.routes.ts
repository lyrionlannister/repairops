import { Router } from "express";
import { MonitoringController } from "../controllers/monitoring.controller.js";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePlatformPermission } from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";

// Salud del sistema: SOLO admin de plataforma. Ver exige
// platform.monitoring.read y reintentar platform.monitoring.manage; ambos
// permisos solo los otorga el flag isPlatformAdmin, nunca un rol de tenant.
export const createMonitoringRouter = (controller: MonitoringController): Router => {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  router.get(
    "/monitoring/system",
    requirePlatformPermission("platform.monitoring.read"),
    controller.system,
  );
  router.get(
    "/monitoring/queues",
    requirePlatformPermission("platform.monitoring.read"),
    controller.listQueues,
  );
  router.get(
    "/monitoring/queues/:queue/failed",
    requirePlatformPermission("platform.monitoring.read"),
    controller.listFailed,
  );
  router.post(
    "/monitoring/queues/:queue/failed/:jobId/retry",
    requirePlatformPermission("platform.monitoring.manage"),
    controller.retryFailed,
  );
  return router;
};
