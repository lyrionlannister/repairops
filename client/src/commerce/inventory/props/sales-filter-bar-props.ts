import type { SalePeriodFilter, SaleStats } from "../types/inventory-stats";

export interface SalesFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  period: SalePeriodFilter;
  onPeriodChange: (value: SalePeriodFilter) => void;
  stats: SaleStats | null;
}
