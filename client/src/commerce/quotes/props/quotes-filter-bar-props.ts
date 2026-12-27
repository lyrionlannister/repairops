import type { FilterChipOption } from "@common/types/filter-chips";
import type { QuoteStatus } from "../types/quotes";

export interface QuotesFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: QuoteStatus | "all";
  statusOptions: Array<FilterChipOption<QuoteStatus | "all">>;
  onStatusFilterChange: (value: QuoteStatus | "all") => void;
}
