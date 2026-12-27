import { useId } from "react";
import type { FC } from "react";
import { SearchInput } from "../ui/list/search-input";
import { BottomSheet } from "../ui/sheet/bottom-sheet";
import { MIN_SEARCH_LENGTH, useGlobalSearch } from "../../hooks/use-global-search";
import type { GlobalSearchDialogProps } from "../../props/global-search-props";
import { GlobalSearchGroup } from "./global-search-group";

export const GlobalSearchDialog: FC<GlobalSearchDialogProps> = ({ onClose }) => {
  const titleId = useId();
  const { search, setSearch, enabled, loading, groups, failed } = useGlobalSearch();
  const total = groups.reduce((sum, group) => sum + group.total, 0);

  const status = () => {
    if (!enabled) return `Escribe al menos ${MIN_SEARCH_LENGTH} letras o números.`;
    if (loading) return "Buscando…";
    if (failed) return "Una parte de la búsqueda falló. Intenta de nuevo.";
    return total === 0 ? "Sin resultados. Prueba con otro nombre, folio o teléfono." : `${total} resultados`;
  };

  return (
    <BottomSheet labelledBy={titleId} onClose={onClose} placement="top" initialFocus="input">
      <h2 id={titleId} className="sr-only">
        Buscar en todo el sistema
      </h2>
      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Nombre, folio, teléfono, equipo o SKU"
      />
      <p role="status" className="py-2 text-sm text-gray-600 dark:text-gray-300">
        {status()}
      </p>
      <div className={`flex flex-col gap-4 ${loading ? "opacity-60" : ""}`}>
        {groups.map((group) => (
          <GlobalSearchGroup key={group.key} group={group} onNavigate={onClose} />
        ))}
      </div>
    </BottomSheet>
  );
};
