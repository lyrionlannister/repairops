import { container } from "tsyringe";
import type { Express } from "express";

import { AuthController } from "../../identity/auth/controllers/auth.controller.js";
import { MfaController } from "../../identity/auth/controllers/mfa.controller.js";
import { PasswordResetController } from "../../identity/auth/controllers/password-reset.controller.js";
import { createAuthRouter } from "../../identity/auth/routes/auth.routes.js";
import { RolesController } from "../../identity/authz/controllers/roles.controller.js";
import { createRolesRouter } from "../../identity/authz/routes/roles.routes.js";
import { createAutomationAdminRouter } from "../../app_platform/automation/routes/automation-admin.routes.js";
import { AutomationAdminController } from "../../app_platform/automation/controllers/automation-admin.controller.js";
import { createN8nIntegrationRouter } from "../../app_platform/integrations/routes/n8n-integration.routes.js";
import { N8nIntegrationController } from "../../app_platform/integrations/controllers/n8n-integration.controller.js";
import { PaymentMethodController } from "../../app_platform/billing/controllers/payment-method.controller.js";
import { BillingController } from "../../app_platform/billing/controllers/billing.controller.js";
import { FiscalProfileController } from "../../app_platform/billing/controllers/fiscal-profile.controller.js";
import {
  createBillingRouter,
  createPlatformBillingRouter,
} from "../../app_platform/billing/routes/billing.routes.js";
import { BillingWebhookController } from "../../app_platform/billing/controllers/billing-webhook.controller.js";
import { createBillingWebhookRouter } from "../../app_platform/billing/routes/billing-webhook.routes.js";
import { WompiBillingController } from "../../app_platform/billing/controllers/wompi-billing.controller.js";
import { WompiWebhookController } from "../../app_platform/billing/controllers/wompi-webhook.controller.js";
import {
  createWompiBillingRouter,
  createWompiWebhookRouter,
} from "../../app_platform/billing/routes/wompi-billing.routes.js";
import { ChatsController } from "../../messaging/chats/controllers/chats.controller.js";
import { createChatsRouter } from "../../messaging/chats/routes/chats.routes.js";
import { LocalController } from "../../app_platform/local/controllers/local.controller.js";
import { createLocalRouter } from "../../app_platform/local/routes/local.routes.js";
import { WhatsappAccountController } from "../../messaging/whatsapp/controllers/whatsapp-account.controller.js";
import { createWhatsappAccountRouter } from "../../messaging/whatsapp/routes/whatsapp-account.routes.js";
import { WhatsappWebhookController } from "../../messaging/whatsapp/controllers/whatsapp-webhook.controller.js";
import { createWhatsappWebhookRouter } from "../../messaging/whatsapp/routes/whatsapp-webhook.routes.js";
import { WhatsappPlatformTemplateController } from "../../messaging/whatsapp/controllers/whatsapp-platform-template.controller.js";
import { createWhatsappPlatformTemplateRouter } from "../../messaging/whatsapp/routes/whatsapp-platform-template.routes.js";
import { WhatsappTenantTemplateController } from "../../messaging/whatsapp/controllers/whatsapp-tenant-template.controller.js";
import { createWhatsappTenantTemplateRouter } from "../../messaging/whatsapp/routes/whatsapp-tenant-template.routes.js";
import { WhatsappTemplateUsageController } from "../../messaging/whatsapp/controllers/whatsapp-template-usage.controller.js";
import { createWhatsappTemplateUsageRouter } from "../../messaging/whatsapp/routes/whatsapp-template-usage.routes.js";
import { RepairNoteController } from "../../commerce/repair-notes/controllers/repair-note.controller.js";
import { createRepairNoteRouter } from "../../commerce/repair-notes/routes/repair-note.routes.js";
import { MessageTemplateController } from "../../messaging/message-templates/controllers/message-template.controller.js";
import { createMessageTemplateRouter } from "../../messaging/message-templates/routes/message-template.routes.js";
import { PriceListController } from "../../commerce/price-list/controllers/price-list.controller.js";
import { PriceListDao } from "../../commerce/price-list/daos/price-list.dao.js";
import { createPriceListRouter } from "../../commerce/price-list/routes/price-list.routes.js";
import { MessageTemplateDao } from "../../messaging/message-templates/daos/message-template.dao.js";
import { SupplierController } from "../../commerce/suppliers/controllers/supplier.controller.js";
import { createSupplierRouter } from "../../commerce/suppliers/routes/supplier.routes.js";
import { NotificationController } from "../../messaging/notifications/controllers/notification.controller.js";
import { createNotificationRouter } from "../../messaging/notifications/routes/notification.routes.js";
import { ServiceTypeController } from "../../commerce/service-types/controllers/service-type.controller.js";
import { createServiceTypeRouter } from "../../commerce/service-types/routes/service-type.routes.js";
import { InventoryController } from "../../commerce/inventory/controllers/inventory.controller.js";
import { createInventoryRouter } from "../../commerce/inventory/routes/inventory.routes.js";
import { InventoryTransferController } from "../../commerce/inventory/controllers/inventory-transfer.controller.js";
import { createInventoryTransferRouter } from "../../commerce/inventory/routes/inventory-transfer.routes.js";
import { InventoryCountController } from "../../commerce/inventory/controllers/inventory-count.controller.js";
import { createInventoryCountRouter } from "../../commerce/inventory/routes/inventory-count.routes.js";
import { SaleController } from "../../commerce/inventory/controllers/sale.controller.js";
import { createSaleRouter } from "../../commerce/inventory/routes/sale.routes.js";
import { createN8nPublicRouter } from "../../messaging/n8n/n8n-public.routes.js";
import { createRequireN8nTenantToken } from "../../messaging/n8n/n8n-auth.middleware.js";
import { N8nTenantTokenService } from "../../messaging/n8n/services/n8n-tenant-token.service.js";
import { N8nTenantTokenController } from "../../messaging/n8n/controllers/n8n-tenant-token.controller.js";
import { RepairNoteDao } from "../../commerce/repair-notes/daos/repair-note.dao.js";
import { RepairNoteDeviceDao } from "../../commerce/repair-notes/daos/repair-note-device.dao.js";
import { ImportStagingController } from "../../app_platform/import-staging/controllers/import-staging.controller.js";
import { createImportStagingRouter } from "../../app_platform/import-staging/routes/import-staging.routes.js";
import { QuoteController } from "../../commerce/quotes/controllers/quote.controller.js";
import { createQuoteRouter } from "../../commerce/quotes/routes/quote.routes.js";
import { CashController } from "../../commerce/cash/controllers/cash.controller.js";
import { createCashRouter } from "../../commerce/cash/routes/cash.routes.js";
import { RevenueAttributionController } from "../../commerce/revenue-attribution/controllers/revenue-attribution.controller.js";
import { createRevenueAttributionRouter } from "../../commerce/revenue-attribution/routes/revenue-attribution.routes.js";
import { ReportsController } from "../../reporting/reports/controllers/reports.controller.js";
import { createDashboardRouter } from "../../reporting/dashboard/routes/dashboard.routes.js";
import { DashboardController } from "../../reporting/dashboard/controllers/dashboard.controller.js";
import { createReportsRouter } from "../../reporting/reports/routes/reports.routes.js";
import { BranchController } from "../../identity/branches/controllers/branch.controller.js";
import { createBranchRouter } from "../../identity/branches/routes/branch.routes.js";
import { CustomerController } from "../../commerce/customers/controllers/customer.controller.js";
import { createCustomerRouter } from "../../commerce/customers/routes/customer.routes.js";
import { ReturnController } from "../../commerce/returns/controllers/return.controller.js";
import { createReturnRouter } from "../../commerce/returns/routes/return.routes.js";
import { LayawayController } from "../../commerce/customers/controllers/layaway.controller.js";
import { createLayawayRouter } from "../../commerce/customers/routes/layaway.routes.js";
import { PlatformController } from "../../app_platform/platform/controllers/platform.controller.js";
import { createPlatformRouter } from "../../app_platform/platform/routes/platform.routes.js";
import { MonitoringController } from "../../app_platform/monitoring/controllers/monitoring.controller.js";
import { createMonitoringRouter } from "../../app_platform/monitoring/routes/monitoring.routes.js";
import { LEGACY_WHATSAPP_PREFIX } from "./rate-limit.js";
import { WhatsappPlatformAccountController } from "../../messaging/whatsapp/controllers/whatsapp-platform-account.controller.js";
import { createWhatsappPlatformAccountRouter } from "../../messaging/whatsapp/routes/whatsapp-platform-account.routes.js";

// Monta todas las rutas de /api/v1/* -- requiere que registerRepositories()
// ya haya corrido (cada controller/dao se resuelve del contenedor aqui).
export function registerRoutes(app: Express): void {
  app.use(
    "/api/v1/auth",
    createAuthRouter(
      container.resolve(AuthController),
      container.resolve(PasswordResetController),
      container.resolve(MfaController),
    ),
  );
  app.use("/api/v1/roles", createRolesRouter(container.resolve(RolesController)));
  app.use(
    "/api/v1/automation",
    createAutomationAdminRouter(container.resolve(AutomationAdminController)),
  );
  app.use(
    "/api/v1/integrations/n8n",
    createN8nIntegrationRouter(
      container.resolve(N8nIntegrationController),
      container.resolve(N8nTenantTokenController),
    ),
  );
  // El router del webhook (publico, sin JWT) va ANTES que el protegido, mismo
  // prefijo -- mismo motivo que el webhook de WhatsApp (ver comentario abajo).
  app.use(
    "/api/v1/billing",
    createBillingWebhookRouter(container.resolve(BillingWebhookController)),
  );
  app.use(
    "/api/v1/billing",
    createWompiWebhookRouter(container.resolve(WompiWebhookController)),
  );
  app.use(
    "/api/v1/billing/wompi",
    createWompiBillingRouter(container.resolve(WompiBillingController)),
  );
  app.use(
    "/api/v1/billing",
    createBillingRouter(
      container.resolve(BillingController),
      container.resolve(FiscalProfileController),
      container.resolve(PaymentMethodController),
    ),
  );
  app.use("/api/v1/platform", createPlatformBillingRouter(container.resolve(BillingController)));
  app.use(
    "/api/v1/platform",
    createPlatformRouter(
      container.resolve(PlatformController),
      container.resolve(MfaController),
      container.resolve(N8nTenantTokenController),
    ),
  );
  app.use("/api/v1/platform", createMonitoringRouter(container.resolve(MonitoringController)));
  app.use("/api/v1/chats", createChatsRouter(container.resolve(ChatsController)));
  app.use("/api/v1/local", createLocalRouter(container.resolve(LocalController)));
  // El router del webhook (publico, sin JWT) va ANTES que el de status/
  // templates (protegido): Express prueba los routers montados en el mismo
  // prefijo en orden, y el router protegido corre su authMiddleware para
  // CUALQUIER path que le llegue (incluido /webhook) antes de intentar
  // matchear una ruta -- si fuera primero, el webhook de Meta (sin JWT)
  // siempre recibiria 401 antes de llegar a su propio router.
  const whatsappWebhookRouter = createWhatsappWebhookRouter(
    container.resolve(WhatsappWebhookController),
  );
  app.use("/api/v1/whatsapp", whatsappWebhookRouter);
  // URL vieja registrada en el panel de Meta: se quita cuando el webhook de
  // la app apunte a /api/v1/whatsapp/webhook.
  app.use(LEGACY_WHATSAPP_PREFIX, whatsappWebhookRouter);
  app.use(
    "/api/v1/whatsapp",
    createWhatsappAccountRouter(container.resolve(WhatsappAccountController)),
  );
  app.use(
    "/api/v1/platform/whatsapp-account",
    createWhatsappPlatformAccountRouter(container.resolve(WhatsappPlatformAccountController)),
  );
  app.use(
    "/api/v1/platform/whatsapp-templates",
    createWhatsappPlatformTemplateRouter(container.resolve(WhatsappPlatformTemplateController)),
  );
  app.use(
    "/api/v1/whatsapp/templates",
    createWhatsappTenantTemplateRouter(container.resolve(WhatsappTenantTemplateController)),
  );
  app.use(
    "/api/v1/whatsapp/template-usages",
    createWhatsappTemplateUsageRouter(container.resolve(WhatsappTemplateUsageController)),
  );
  app.use("/api/v1/repair-notes", createRepairNoteRouter(container.resolve(RepairNoteController)));
  app.use(
    "/api/v1/message-templates",
    createMessageTemplateRouter(container.resolve(MessageTemplateController)),
  );
  app.use("/api/v1/suppliers", createSupplierRouter(container.resolve(SupplierController)));
  app.use("/api/v1/price-list", createPriceListRouter(container.resolve(PriceListController)));
  app.use(
    "/api/v1/import-staging",
    createImportStagingRouter(
      container.resolve(ImportStagingController),
      createRequireN8nTenantToken(container.resolve(N8nTenantTokenService)),
    ),
  );
  app.use(
    "/api/v1/notifications",
    createNotificationRouter(container.resolve(NotificationController)),
  );
  // Montado ANTES de "/api/v1/inventory": ese router tiene "/:id" (GET), que
  // matchearía "transfers" como id si este fuera segundo -- mismo criterio
  // de orden que el webhook de WhatsApp vs su router protegido.
  app.use(
    "/api/v1/inventory/transfers",
    createInventoryTransferRouter(container.resolve(InventoryTransferController)),
  );
  app.use(
    "/api/v1/inventory/counts",
    createInventoryCountRouter(container.resolve(InventoryCountController)),
  );
  app.use("/api/v1/inventory", createInventoryRouter(container.resolve(InventoryController)));
  app.use("/api/v1/sales", createSaleRouter(container.resolve(SaleController)));
  app.use("/api/v1/quotes", createQuoteRouter(container.resolve(QuoteController)));
  app.use("/api/v1/cash", createCashRouter(container.resolve(CashController)));
  app.use(
    "/api/v1/settings",
    createRevenueAttributionRouter(container.resolve(RevenueAttributionController)),
  );
  app.use("/api/v1/dashboard", createDashboardRouter(container.resolve(DashboardController)));
  app.use("/api/v1/reports", createReportsRouter(container.resolve(ReportsController)));
  app.use(
    "/api/v1/service-types",
    createServiceTypeRouter(container.resolve(ServiceTypeController)),
  );
  app.use("/api/v1/branches", createBranchRouter(container.resolve(BranchController)));
  app.use("/api/v1/customers", createCustomerRouter(container.resolve(CustomerController)));
  app.use("/api/v1/returns", createReturnRouter(container.resolve(ReturnController)));
  app.use("/api/v1/layaways", createLayawayRouter(container.resolve(LayawayController)));
  app.use(
    "/api/v1/n8n",
    createN8nPublicRouter(
      container.resolve(MessageTemplateDao),
      container.resolve(PriceListDao),
      container.resolve(RepairNoteDao),
      container.resolve(RepairNoteDeviceDao),
      createRequireN8nTenantToken(container.resolve(N8nTenantTokenService)),
    ),
  );
}
