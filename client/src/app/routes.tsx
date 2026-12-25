import { AuthPage } from "../identity/auth/pages/auth-page";
import { DASHBOARD_PAGE_META } from "../home/utils/page-meta";
import { CHATS_PAGE_META } from "../messaging/chats/utils/page-meta";
import { REPAIR_NOTES_PAGE_META } from "../commerce/repair-notes/utils/page-meta";
import { CASH_PAGE_META } from "../commerce/cash/utils/page-meta";
import { INVENTORY_PAGE_META, QUICK_SALE_PAGE_META } from "../commerce/inventory/utils/page-meta";
import { lazyPage } from "./lazy-page";
import { prefetchJson } from "@common/utils/prefetch";
import type { RoutePrefetchArgs } from "@common/types/route-prefetch";
import {
  cashPrefetch,
  chatsPrefetch,
  dashboardPrefetch,
  inventoryPrefetch,
  quickSalePrefetch,
  repairNoteDetailPrefetch,
  repairNotesPrefetch,
} from "./route-prefetch";
const ChatsPage = lazyPage(() => import("../messaging/chats/pages/chats-page"), "ChatsPage");
const RegisterPage = lazyPage(() => import("../identity/auth/pages/register-page"), "RegisterPage");
const VerifyEmailPage = lazyPage(
  () => import("../identity/auth/pages/verify-email-page"),
  "VerifyEmailPage",
);
const OnboardingBusinessPage = lazyPage(
  () => import("../identity/auth/pages/onboarding-business-page"),
  "OnboardingBusinessPage",
);
const OnboardingPlanPage = lazyPage(
  () => import("../identity/auth/pages/onboarding-plan-page"),
  "OnboardingPlanPage",
);
const NotFound = lazyPage(() => import("../core/common/pages/not-found"), "NotFound");
const HomePage = lazyPage(() => import("../home/pages/home-page"), "HomePage");
const UsersPage = lazyPage(() => import("../identity/users/pages/users-page"), "UsersPage");
const UserFormPage = lazyPage(
  () => import("../identity/users/pages/user-form-page"),
  "UserFormPage",
);
const RolesPage = lazyPage(() => import("../identity/roles/pages/roles-page"), "RolesPage");
const MonitoringPage = lazyPage(
  () => import("../app_platform/monitoring/pages/monitoring-page"),
  "MonitoringPage",
);
const WhatsappPlatformPage = lazyPage(
  () => import("../app_platform/whatsapp/pages/whatsapp-platform-page"),
  "WhatsappPlatformPage",
);
const WhatsappPlatformTemplateEditorPage = lazyPage(
  () => import("../app_platform/whatsapp/pages/whatsapp-platform-template-editor-page"),
  "WhatsappPlatformTemplateEditorPage",
);
const LocalPage = lazyPage(() => import("../app_platform/local/pages/local-page"), "LocalPage");
const SubscriptionPage = lazyPage(
  () => import("../app_platform/billing/pages/subscription-page"),
  "SubscriptionPage",
);
const TenantsPage = lazyPage(
  () => import("../app_platform/billing/pages/tenants-page"),
  "TenantsPage",
);
const BillingOverviewPage = lazyPage(
  () => import("../app_platform/billing/pages/billing-overview-page"),
  "BillingOverviewPage",
);
const TenantSubscriptionPage = lazyPage(
  () => import("../app_platform/billing/pages/tenant-subscription-page"),
  "TenantSubscriptionPage",
);
const ProfilePage = lazyPage(() => import("../identity/auth/pages/profile-page"), "ProfilePage");
const RepairNotesPage = lazyPage(
  () => import("../commerce/repair-notes/pages/repair-notes-page"),
  "RepairNotesPage",
);
const RepairNoteFormPage = lazyPage(
  () => import("../commerce/repair-notes/pages/repair-note-form-page"),
  "RepairNoteFormPage",
);
const RepairNotePrintPage = lazyPage(
  () => import("../commerce/repair-notes/pages/repair-note-print-page"),
  "RepairNotePrintPage",
);
const RepairNoteDetailPage = lazyPage(
  () => import("../commerce/repair-notes/pages/repair-note-detail-page"),
  "RepairNoteDetailPage",
);
const MessageTemplatesPage = lazyPage(
  () => import("../messaging/message-templates/pages/message-templates-page"),
  "MessageTemplatesPage",
);
const MessageTemplateFormPage = lazyPage(
  () => import("../messaging/message-templates/pages/message-template-form-page"),
  "MessageTemplateFormPage",
);
const WhatsappPage = lazyPage(
  () => import("../messaging/whatsapp/pages/whatsapp-page"),
  "WhatsappPage",
);
const WhatsappTemplateEditorPage = lazyPage(
  () => import("../messaging/whatsapp/pages/whatsapp-template-editor-page"),
  "WhatsappTemplateEditorPage",
);
const WhatsappTemplateImportPage = lazyPage(
  () => import("../messaging/whatsapp/pages/whatsapp-template-import-page"),
  "WhatsappTemplateImportPage",
);
const PriceListPage = lazyPage(
  () => import("../commerce/price-list/pages/price-list-page"),
  "PriceListPage",
);
const PriceListItemFormPage = lazyPage(
  () => import("../commerce/price-list/pages/price-list-item-form-page"),
  "PriceListItemFormPage",
);
const ImportPriceListPage = lazyPage(
  () => import("../commerce/price-list/pages/import-price-list-page"),
  "ImportPriceListPage",
);
const InventoryPage = lazyPage(
  () => import("../commerce/inventory/pages/inventory-page"),
  "InventoryPage",
);
const InventoryItemFormPage = lazyPage(
  () => import("../commerce/inventory/pages/inventory-item-form-page"),
  "InventoryItemFormPage",
);
const QuickSalePage = lazyPage(
  () => import("../commerce/inventory/pages/quick-sale-page"),
  "QuickSalePage",
);
const SalesPage = lazyPage(() => import("../commerce/inventory/pages/sales-page"), "SalesPage");
const ReturnPage = lazyPage(() => import("../commerce/returns/pages/return-page"), "ReturnPage");
const InventoryTransfersPage = lazyPage(
  () => import("../commerce/inventory/pages/inventory-transfers-page"),
  "InventoryTransfersPage",
);
const InventoryCountPage = lazyPage(
  () => import("../commerce/inventory/pages/inventory-count-page"),
  "InventoryCountPage",
);
const LayawaysPage = lazyPage(
  () => import("../commerce/customers/pages/layaways-page"),
  "LayawaysPage",
);
const LayawayFormPage = lazyPage(
  () => import("../commerce/customers/pages/layaway-form-page"),
  "LayawayFormPage",
);
const QuotesPage = lazyPage(() => import("../commerce/quotes/pages/quotes-page"), "QuotesPage");
const QuoteFormPage = lazyPage(
  () => import("../commerce/quotes/pages/quote-form-page"),
  "QuoteFormPage",
);
const QuotePrintPage = lazyPage(
  () => import("../commerce/quotes/pages/quote-print-page"),
  "QuotePrintPage",
);
const CashPage = lazyPage(() => import("../commerce/cash/pages/cash-page"), "CashPage");
const CashCutPrintPage = lazyPage(
  () => import("../commerce/cash/pages/cash-cut-print-page"),
  "CashCutPrintPage",
);
const SuppliersPage = lazyPage(
  () => import("../commerce/suppliers/pages/suppliers-page"),
  "SuppliersPage",
);
const SupplierFormPage = lazyPage(
  () => import("../commerce/suppliers/pages/supplier-form-page"),
  "SupplierFormPage",
);
const BranchesPage = lazyPage(
  () => import("../identity/branches/pages/branches-page"),
  "BranchesPage",
);
const BranchFormPage = lazyPage(
  () => import("../identity/branches/pages/branch-form-page"),
  "BranchFormPage",
);
const CustomersPage = lazyPage(
  () => import("../commerce/customers/pages/customers-page"),
  "CustomersPage",
);
const ReportsPage = lazyPage(
  () => import("../reporting/reports/pages/reports-page"),
  "ReportsPage",
);
const CustomerFormPage = lazyPage(
  () => import("../commerce/customers/pages/customer-form-page"),
  "CustomerFormPage",
);
const CustomerDetailPage = lazyPage(
  () => import("../commerce/customers/pages/customer-detail-page"),
  "CustomerDetailPage",
);
const CustomerDevicesPage = lazyPage(
  () => import("../commerce/customers/pages/customer-devices-page"),
  "CustomerDevicesPage",
);

const MfaEnrollPage = lazyPage(
  () => import("../identity/auth/pages/mfa-enroll-page"),
  "MfaEnrollPage",
);
const ForgotPasswordPage = lazyPage(
  () => import("../identity/auth/pages/forgot-password-page"),
  "ForgotPasswordPage",
);
const ResetPasswordPage = lazyPage(
  () => import("../identity/auth/pages/reset-password-page"),
  "ResetPasswordPage",
);

export const publicRoutes = [
  {
    path: "/identity/sign-in",
    element: <AuthPage />,
  },
  {
    path: "/identity/sign-up",
    element: <RegisterPage />,
  },
  {
    path: "/identity/forgot-password",
    element: <ForgotPasswordPage />,
  },
  {
    path: "/identity/reset-password",
    element: <ResetPasswordPage />,
  },
  {
    path: "/identity/verify-email",
    element: <VerifyEmailPage />,
  },
  {
    path: "/identity/mfa-enroll",
    element: <MfaEnrollPage />,
  },
  {
    path: "/identity/onboarding",
    element: <OnboardingBusinessPage />,
  },
  {
    path: "/identity/onboarding/plan",
    element: <OnboardingPlanPage />,
  },
  {
    path: "*",
    element: <NotFound />,
  },
];

export const protectedRoutes = [
  {
    path: "/home",
    meta: DASHBOARD_PAGE_META,
    element: <HomePage />,
    prefetch: dashboardPrefetch,
  },
  {
    path: "/messaging/chats",
    meta: CHATS_PAGE_META,
    element: <ChatsPage />,
    prefetch: chatsPrefetch,
  },
  {
    path: "/identity/users",
    element: <UsersPage />,
  },
  {
    path: "/identity/users/new",
    element: <UserFormPage />,
  },
  {
    path: "/identity/users/:id/edit",
    element: <UserFormPage />,
  },
  {
    path: "/identity/roles",
    element: <RolesPage />,
  },
  {
    path: "/platform/local",
    element: <LocalPage />,
  },
  {
    path: "/platform/subscription",
    element: <SubscriptionPage />,
  },
  {
    path: "/platform/billing",
    element: <BillingOverviewPage />,
  },
  {
    path: "/platform/tenants",
    element: <TenantsPage />,
  },
  {
    path: "/platform/monitoring",
    element: <MonitoringPage />,
  },
  {
    path: "/platform/whatsapp",
    element: <WhatsappPlatformPage />,
  },
  {
    path: "/platform/whatsapp/templates/new",
    element: <WhatsappPlatformTemplateEditorPage />,
  },
  {
    path: "/platform/whatsapp/templates/:id/edit",
    element: <WhatsappPlatformTemplateEditorPage />,
  },
  {
    path: "/platform/tenants/:tenantId/edit",
    element: <TenantSubscriptionPage />,
  },
  {
    path: "/identity/profile",
    element: <ProfilePage />,
  },
  {
    path: "/commerce/repair-notes",
    meta: REPAIR_NOTES_PAGE_META,
    element: <RepairNotesPage />,
    prefetch: repairNotesPrefetch,
  },
  {
    path: "/commerce/repair-notes/new",
    element: <RepairNoteFormPage />,
  },
  {
    path: "/commerce/repair-notes/:id",
    element: <RepairNoteDetailPage />,
    prefetch: repairNoteDetailPrefetch,
    bootPreload: ({ id }: RoutePrefetchArgs["params"]) =>
      Promise.all([RepairNoteDetailPage.preload(), prefetchJson(`/repair-notes/${id}`)]),
  },
  {
    path: "/commerce/repair-notes/:id/edit",
    element: <RepairNoteFormPage />,
  },
  {
    path: "/commerce/repair-notes/:id/print",
    element: <RepairNotePrintPage />,
  },
  {
    path: "/messaging/message-templates",
    element: <MessageTemplatesPage />,
  },
  {
    path: "/messaging/message-templates/new",
    element: <MessageTemplateFormPage />,
  },
  {
    path: "/messaging/message-templates/:id/edit",
    element: <MessageTemplateFormPage />,
  },
  {
    path: "/messaging/whatsapp",
    element: <WhatsappPage />,
  },
  {
    path: "/messaging/whatsapp/templates/new",
    element: <WhatsappTemplateEditorPage />,
  },
  {
    path: "/messaging/whatsapp/templates/import",
    element: <WhatsappTemplateImportPage />,
  },
  {
    path: "/messaging/whatsapp/templates/:id/edit",
    element: <WhatsappTemplateEditorPage />,
  },
  {
    path: "/commerce/suppliers",
    element: <SuppliersPage />,
  },
  {
    path: "/commerce/suppliers/new",
    element: <SupplierFormPage />,
  },
  {
    path: "/commerce/suppliers/:id/edit",
    element: <SupplierFormPage />,
  },
  {
    path: "/identity/branches",
    element: <BranchesPage />,
  },
  {
    path: "/identity/branches/new",
    element: <BranchFormPage />,
  },
  {
    path: "/identity/branches/:id/edit",
    element: <BranchFormPage />,
  },
  {
    path: "/commerce/customers",
    element: <CustomersPage />,
  },
  {
    path: "/commerce/customers/new",
    element: <CustomerFormPage />,
  },
  {
    path: "/commerce/customers/:id",
    element: <CustomerDetailPage />,
  },
  {
    path: "/commerce/customers/:id/devices",
    element: <CustomerDevicesPage />,
  },
  {
    path: "/commerce/customers/:id/edit",
    element: <CustomerFormPage />,
  },
  {
    path: "/commerce/price-list",
    element: <PriceListPage />,
  },
  {
    path: "/commerce/price-list/new",
    element: <PriceListItemFormPage />,
  },
  {
    path: "/commerce/price-list/:id/edit",
    element: <PriceListItemFormPage />,
  },
  {
    path: "/commerce/price-list/import",
    element: <ImportPriceListPage />,
  },
  {
    path: "/commerce/inventory",
    meta: INVENTORY_PAGE_META,
    element: <InventoryPage />,
    prefetch: inventoryPrefetch,
  },
  {
    path: "/commerce/inventory/new",
    element: <InventoryItemFormPage />,
  },
  {
    path: "/commerce/inventory/:id/edit",
    element: <InventoryItemFormPage />,
  },
  {
    path: "/commerce/sales/new",
    meta: QUICK_SALE_PAGE_META,
    element: <QuickSalePage />,
    prefetch: quickSalePrefetch,
  },
  {
    path: "/commerce/sales",
    element: <SalesPage />,
  },
  {
    path: "/commerce/returns",
    element: <ReturnPage />,
  },
  {
    path: "/commerce/inventory/transfers",
    element: <InventoryTransfersPage />,
  },
  {
    path: "/commerce/inventory/counts",
    element: <InventoryCountPage />,
  },
  {
    path: "/commerce/layaways",
    element: <LayawaysPage />,
  },
  {
    path: "/commerce/layaways/new",
    element: <LayawayFormPage />,
  },
  {
    path: "/commerce/quotes",
    element: <QuotesPage />,
  },
  {
    path: "/commerce/quotes/new",
    element: <QuoteFormPage />,
  },
  {
    path: "/commerce/quotes/:id/edit",
    element: <QuoteFormPage />,
  },
  {
    path: "/commerce/quotes/:id/print",
    element: <QuotePrintPage />,
  },
  {
    path: "/commerce/cash",
    meta: CASH_PAGE_META,
    prefetch: cashPrefetch,
    element: <CashPage />,
  },
  {
    path: "/commerce/cash/cuts/:id/print",
    element: <CashCutPrintPage />,
  },
  {
    path: "/reporting/reports",
    element: <ReportsPage />,
  },
];
