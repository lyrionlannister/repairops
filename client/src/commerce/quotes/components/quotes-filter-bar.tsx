import type { FC } from "react";
import { FilterChips } from "@ui/list/filter-chips";
import { ListToolbar } from "@ui/list/list-toolbar";
import type { QuotesFilterBarProps } from "../props/quotes-filter-bar-props";

export const QuotesFilterBar: FC<QuotesFilterBarProps> = ({
  search,
  onSearchChange,
  statusFilter,
  statusOptions,
  onStatusFilterChange,
}) => (
  <ListToolbar
    search={{ value: search, onChange: onSearchChange, placeholder: "Cliente, folio o equipo" }}
  >
    <FilterChips
      label="Filtrar por estado"
      options={statusOptions}
      value={statusFilter}
      onChange={onStatusFilterChange}
    />
  </ListToolbar>
);
