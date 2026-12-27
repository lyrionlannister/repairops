import { Suspense } from "react";
import { Outlet, useLocation } from "react-router";

import { useSidebar } from "../hooks/use-sidebar";
import { useAuthGuard } from "../hooks/use-auth-guard";
import { AsideMenu } from "../components/menu/aside-menu";
import { BottomNav } from "../components/menu/bottom-nav";
import { NavbarMenu } from "../components/menu/navbar-menu";
import { SidebarProvider } from "../contexts/providers/sidebar-provider";
import { BranchProvider } from "../contexts/providers/branch-provider";
import { signInNavbarItems } from "../../../config/app/navbar/sign-in-navbar-items";
import { Backdrop } from "../components/menu/backdrop";
import { usePermissions } from "../hooks/use-permissions";
import { useLayoutResizeNotifier } from "../hooks/use-layout-resize-notifier";
import { requiredPermissionsFor, visibleNavItems } from "../utils/visible-nav-items";
import { useCurrentUser } from "../hooks/use-current-user";
import { AccessDenied } from "../components/access-denied";
import { PageShellSkeleton } from "../components/page-shell/page-shell-skeleton";

const LayoutContent: React.FC = () => {
  useAuthGuard("/identity/sign-in");
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();
  const { canAny } = usePermissions();
  const navItems = visibleNavItems(signInNavbarItems, canAny);
  const { pathname } = useLocation();
  const currentUser = useCurrentUser();
  const required = requiredPermissionsFor(pathname, signInNavbarItems);
  // /home no se bloquea: sin dashboard.read redirige solo a la primera sección permitida.
  const denied = Boolean(
    currentUser && pathname !== "/home" && required && !canAny(...required),
  );
  const notifyLayoutResize = useLayoutResizeNotifier();

  return (
    <div className="flex h-dvh overflow-hidden bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <div>
        <AsideMenu navItems={navItems} />
        <Backdrop />
      </div>
      <div
        className={`flex min-h-0 min-w-0 flex-1 flex-col transition-[margin-left] duration-300 ease-in-out ${
          isExpanded || isHovered ? "lg:ml-72.5" : "lg:ml-22.5"
        } ${isMobileOpen ? "ml-0" : ""}`}
        onTransitionEnd={notifyLayoutResize}
      >
        <NavbarMenu />
        <main className="custom-scrollbar flex min-h-0 w-full flex-1 flex-col overflow-y-auto p-4 md:p-6">
          {denied ? (
            <AccessDenied />
          ) : (
            <Suspense fallback={<PageShellSkeleton />}>
              <Outlet />
            </Suspense>
          )}
        </main>
        <BottomNav />
      </div>
    </div>
  );
};

// Shell autenticado de la app completa (sidebar + navbar + outlet) -- lo
// monta toda ruta protegida (/<modulo>/<ruta>), no solo las de rol
// admin/owner.
export const AppShell: React.FC = () => {
  return (
    <SidebarProvider>
      <BranchProvider>
        <LayoutContent />
      </BranchProvider>
    </SidebarProvider>
  );
};
