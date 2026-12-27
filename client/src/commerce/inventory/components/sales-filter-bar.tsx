import type { FC } from "react";
import { FilterChips } from "@ui/list/filter-chips";
import { ListToolbar } from "@ui/list/list-toolbar";
import { formatMoney } from "../utils/format";
import { SALE_PERIOD_OPTIONS } from "../utils/sale-record";
import type { SalesFilterBarProps } from "../props/sales-filter-bar-props";

export const SalesFilterBar: FC<SalesFilterBarProps> = ({
  search,
  onSearchChange,
  period,
  onPeriodChange,
  stats,
}) => (
  <ListToolbar
    search={{ value: search, onChange: onSearchChange, placeholder: "Buscar por cliente o folio" }}
  >
    <FilterChips
      label="Filtrar por periodo"
      options={SALE_PERIOD_OPTIONS}
      value={period}
      onChange={onPeriodChange}
    />
    {stats && (
      <p className="text-sm text-gray-600 tabular-nums xl:ml-auto dark:text-gray-300">
        {stats.count} {stats.count === 1 ? "venta" : "ventas"} ·{" "}
        <span className="font-semibold">{formatMoney(Number(stats.total))}</span>
      </p>
    )}
  </ListToolbar>
);
