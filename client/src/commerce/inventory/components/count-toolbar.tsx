import type { FC } from "react";
import { FilterChips } from "@ui/list/filter-chips";
import { ListToolbar } from "@ui/list/list-toolbar";
import type { CountToolbarProps } from "../props/inventory-count-props";

export const CountToolbar: FC<CountToolbarProps> = ({
  search,
  onSearchChange,
  tab,
  tabOptions,
  onTabChange,
  isOpen,
  progress,
}) => (
  <ListToolbar
    search={{ value: search, onChange: onSearchChange, placeholder: "Buscar producto o SKU" }}
  >
    {isOpen && (
      <FilterChips
        label="Filtrar líneas del conteo"
        options={tabOptions}
        value={tab}
        onChange={onTabChange}
      />
    )}
    <div className="flex items-center gap-3 xl:ml-auto xl:w-72">
      <div
        role="progressbar"
        aria-label="Avance del conteo"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.counted}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800"
      >
        <div className="h-full bg-brand-600" style={{ width: `${progress.percent}%` }} />
      </div>
      <p className="text-sm text-gray-600 tabular-nums dark:text-gray-300">
        {progress.counted} de {progress.total} contados
      </p>
    </div>
  </ListToolbar>
);
