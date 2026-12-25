import { Router } from "express";
import { WompiBillingController } from "../controllers/wompi-billing.controller.js";
import { WompiWebhookController } from "../controllers/wompi-webhook.controller.js";
import { verifyWompiEventMiddleware } from "../middlewares/verify-wompi-event.middleware.js";
import { authMiddleware } from "../../../identity/auth/middlewares/auth.middleware.js";
import { requirePermission } from "../../../identity/authz/require-permission.middleware.js";
import { publicIdParam } from "../../../core/http/public-id/public-id-request.js";
import { tenantMiddleware } from "../../../core/tenancy/tenant.middleware.js";

// Público a propósito -- Wompi llama sin JWT; el checksum del evento es la
// única autenticación, igual que el webhook de Stripe.
export const createWompiWebhookRouter = (controller: WompiWebhookController): Router => {
  const router = Router();
  router.post("/wompi/events", verifyWompiEventMiddleware, controller.receive);
  return router;
};

export const createWompiBillingRouter = (controller: WompiBillingController): Router => {
  const router = Router();
  router.use(authMiddleware, tenantMiddleware);
  router.param("id", publicIdParam("wompi_payment_sources"));
  router.get("/acceptance", requirePermission("billing.manage"), controller.getAcceptance);
  router.get("/payment-source", requirePermission("billing.read"), controller.getPaymentSource);
  router.post(
    "/payment-source",
    requirePermission("billing.manage"),
    controller.registerPaymentSource,
  );
  router.get(
    "/payment-source/attempts/:id",
    requirePermission("billing.manage"),
    controller.getPaymentSourceAttempt,
  );
  router.get("/pending-payment", requirePermission("billing.read"), controller.getPendingPayment);
  router.post("/pending-payment", requirePermission("billing.manage"), controller.reopenPayment);
  router.post("/renewal/cancel", requirePermission("billing.manage"), controller.cancelRenewal);
  router.post("/renewal/resume", requirePermission("billing.manage"), controller.resumeRenewal);
  return router;
};
