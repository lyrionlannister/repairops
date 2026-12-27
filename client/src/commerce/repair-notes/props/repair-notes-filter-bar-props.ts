import type { FilterChipOption } from "@common/types/filter-chips";
import type { RepairNoteStatusFilter } from "../types/repair-notes";

export interface RepairNotesFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: RepairNoteStatusFilter;
  statusOptions: Array<FilterChipOption<RepairNoteStatusFilter>>;
  onStatusFilterChange: (value: RepairNoteStatusFilter) => void;
}
