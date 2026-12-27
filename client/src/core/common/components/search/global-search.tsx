import { useCallback, useState } from "react";
import type { FC } from "react";
import { Search } from "lucide-react";
import { SEARCH_SOURCES } from "../../../../config/app/search/search-sources";
import { usePermissions } from "../../hooks/use-permissions";
import { useSearchShortcut } from "../../hooks/use-search-shortcut";
import { GlobalSearchDialog } from "./global-search-dialog";

export const GlobalSearch: FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { canAny } = usePermissions();
  const available = SEARCH_SOURCES.some((source) => canAny(...source.permissions));
  const open = useCallback(() => {
    if (available) setIsOpen(true);
  }, [available]);
  useSearchShortcut(open);

  if (!available) return null;

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Buscar en todo el sistema"
        aria-keyshortcuts="Control+K Meta+K"
        className="ml-auto flex size-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 lg:mr-4 lg:ml-0 lg:w-56 xl:w-72 lg:justify-start lg:px-3 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-800"
      >
        <Search className="size-5 lg:size-4" aria-hidden />
        <span className="hidden flex-1 text-left text-sm lg:block">Buscar…</span>
        <kbd className="hidden font-sans text-xs text-gray-500 lg:block dark:text-gray-400">
          Ctrl K
        </kbd>
      </button>
      {isOpen && <GlobalSearchDialog onClose={() => setIsOpen(false)} />}
    </>
  );
};
