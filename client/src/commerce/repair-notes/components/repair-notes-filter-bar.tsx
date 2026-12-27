import type { FC } from "react";
import { FilterChips } from "@ui/list/filter-chips";
import { ListToolbar } from "@ui/list/list-toolbar";
import type { RepairNotesFilterBarProps } from "../props/repair-notes-filter-bar-props";

export const RepairNotesFilterBar: FC<RepairNotesFilterBarProps> = ({
  search,
  onSearchChange,
  statusFilter,
  statusOptions,
  onStatusFilterChange,
}) => (
  <ListToolbar
    search={{
      value: search,
      onChange: onSearchChange,
      placeholder: "Cliente, equipo, folio o teléfono",
    }}
  >
    <FilterChips
      label="Filtrar por estado"
      options={statusOptions}
      value={statusFilter}
      onChange={onStatusFilterChange}
    />
  </ListToolbar>
);
