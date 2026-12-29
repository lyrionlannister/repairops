import { Router } from "express";
import { BillingController } from "../controllers/billing.controller.js";
import { FiscalProfileController } from "../controllers/fiscal-profile.controller.js";
import { PaymentMethodController } from "../controllers/payment-method.controller.js";
import { requireIdempotencyKey } from "../utils/idempotency-key.js";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import {
  requirePermission,
  requirePlatformPermission,
} from "../../../identity/authz/require-permission.middleware.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";

/**
 * Todo va en un solo router montado en `/api/v1/billing`, la base que un taller con el pago
 * vencido puede seguir usando. Cada POST exige `Idempotency-Key`.
 */
export const createBillingRouter = (
  controller: BillingController,
  fiscalProfile: FiscalProfileController,
  paymentMethod: PaymentMethodController,
): Router => {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  const read = requirePermission("billing.read");
  const manage = [requirePermission("billing.manage"), requireIdempotencyKey];
  router.get("/fiscal-profile", read, fiscalProfile.get);
  router.put("/fiscal-profile", requirePermission("billing.manage"), fiscalProfile.save);
  router.get("/plan", read, controller.getPlan);
  router.get("/public-plans", read, controller.listPublicPlans);
  router.post("/select-plan", manage, controller.selectPlan);
  router.post("/pending-payment", manage, controller.payPending);
  router.post("/renewal/cancel", manage, controller.cancelRenewal);
  router.post("/renewal/resume", manage, controller.resumeRenewal);
  router.get("/whatsapp-packages", read, controller.listWhatsappPackages);
  router.post("/whatsapp-packages/:size/checkout", manage, controller.buyWhatsappPackage);
  router.get("/extras", read, controller.listExtras);
  router.post("/extras/checkout", manage, controller.buyExtras);
  router.post("/payment-method/prepare", manage, paymentMethod.prepare);
  router.post("/payment-method", manage, paymentMethod.register);
  router.get("/payment-method", read, paymentMethod.get);
  router.post("/payment-method/:methodId/refresh", manage, paymentMethod.refresh);
  return router;
};

export const createPlatformBillingRouter = (controller: BillingController): Router => {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  router.get("/plans", requirePlatformPermission("platform.plans.manage"), controller.listPlans);
  router.get(
    "/tenants",
    requirePlatformPermission("platform.tenants.read"),
    controller.listTenants,
  );
  router.get(
    "/billing/overview",
    requirePlatformPermission("platform.tenants.read"),
    controller.getOverview,
  );
  router.patch(
    "/tenants/:tenantId/subscription",
    requirePlatformPermission("platform.subscriptions.manage"),
    controller.assignSubscription,
  );
  return router;
};
