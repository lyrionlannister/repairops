import type { FC } from "react";
import { NavLink } from "react-router";
import { Menu } from "lucide-react";
import { BOTTOM_NAV_ITEMS } from "../../../../config/app/navbar/bottom-nav-items";
import { usePermissions } from "../../hooks/use-permissions";
import { useSidebar } from "../../hooks/use-sidebar";

const ITEM_CLASS =
  "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium";
const IDLE_CLASS = "text-gray-600 dark:text-gray-300";

export const BottomNav: FC = () => {
  const { canAny } = usePermissions();
  const { isMobileOpen, toggleMobileSidebar } = useSidebar();

  return (
    <nav
      aria-label="Accesos rápidos"
      className="flex shrink-0 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-gray-800 dark:bg-gray-900"
    >
      {BOTTOM_NAV_ITEMS.filter((item) => canAny(...item.permissions)).map(
        ({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `${ITEM_CLASS} ${isActive ? "text-brand-600 dark:text-brand-400" : IDLE_CLASS}`
            }
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </NavLink>
        ),
      )}
      <button
        type="button"
        aria-expanded={isMobileOpen}
        onClick={toggleMobileSidebar}
        className={`${ITEM_CLASS} ${IDLE_CLASS}`}
      >
        <Menu className="size-5" aria-hidden />
        Más
      </button>
    </nav>
  );
};
