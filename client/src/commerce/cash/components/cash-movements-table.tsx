import type { FC } from "react";
import { Link } from "react-router";
import { ArrowDownCircle, ArrowUpCircle, ExternalLink, Plus, Wallet, X } from "lucide-react";
import { Button } from "@ui/button/button";
import { Select } from "@ui/select/select";
import { FilterChips } from "@ui/list/filter-chips";
import { DataTable } from "@ui/table/data-table";
import { METHOD_LABELS, ORIGIN_LABELS, formatTime } from "../utils/format";
import {
  MOVEMENT_TYPE_OPTIONS,
  amountTone,
  movementSubtitle,
  signedAmount,
} from "../utils/movement-record";
import type { CashMovementsTableProps } from "../props/cash-movements-table-props";

const HEADER =
  "px-5 py-3 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400";
const ORIGIN_OPTIONS = [
  "sale",
  "repair_note",
  "layaway",
  "return",
  "customer_payment",
  "manual",
] as const;

export const CashMovementsTable: FC<CashMovementsTableProps> = ({
  rows,
  pageItems,
  totalMovements,
  filters,
  hasFilters,
  page,
  pageSize,
  totalPages,
  totalItems,
  startIndex,
  onFilterChange,
  onClearFilters,
  onPageChange,
  onPageSizeChange,
  onRegisterIncome,
}) => (
  <DataTable
    containerClassName="shrink-0 xl:min-h-128"
    isEmpty={rows.length === 0}
    empty={{
      icon: <Wallet />,
      title: hasFilters
        ? "Ningún movimiento coincide con los filtros."
        : "Sin movimientos registrados todavía.",
      description: hasFilters
        ? "Prueba con otros filtros."
        : "Los cobros, ventas y movimientos manuales aparecerán aquí.",
      action: (
        <Button
          variant="primary"
          startIcon={<Plus className="size-4" />}
          onClick={onRegisterIncome}
        >
          Registrar ingreso
        </Button>
      ),
    }}
    pagination={{
      page,
      pageSize,
      totalPages,
      totalItems,
      startIndex,
      onPageChange,
      onPageSizeChange,
    }}
    toolbar={
      <div className="flex flex-col gap-3 border-b border-gray-100 p-4 xl:flex-row xl:items-center dark:border-gray-800">
        <div className="xl:mr-auto">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">Movimientos</h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {hasFilters ? `${rows.length} de ${totalMovements}` : `${totalMovements}`} en este turno
          </p>
        </div>
        <FilterChips
          label="Filtrar por tipo"
          options={MOVEMENT_TYPE_OPTIONS}
          value={filters.type || "all"}
          onChange={(value) => onFilterChange("type", value === "all" ? "" : value)}
        />
        <div className="grid grid-cols-2 gap-2 xl:flex xl:items-center xl:[&>*]:w-48">
          <Select
            label="Método"
            value={filters.method}
            onChange={(value) => onFilterChange("method", value)}
            placeholder="Método"
            options={Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label }))}
          />
          <Select
            label="Origen"
            value={filters.origin}
            onChange={(value) => onFilterChange("origin", value)}
            placeholder="Origen"
            options={ORIGIN_OPTIONS.map((value) => ({ value, label: ORIGIN_LABELS[value] }))}
          />
          {hasFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-3 text-sm xl:w-auto! text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5"
            >
              <X className="size-4" aria-hidden />
              Limpiar
            </button>
          )}
        </div>
      </div>
    }
    records={pageItems.map((movement) => ({
      id: movement.id,
      title: movement.originLabel,
      subtitle: movementSubtitle(movement, formatTime(movement.createdAt)),
      amount: <span className={amountTone(movement)}>{signedAmount(movement)}</span>,
      details: [
        { label: "Tipo", value: movement.type === "income" ? "Ingreso" : "Egreso" },
        { label: "Hora", value: formatTime(movement.createdAt) },
        { label: "Método", value: METHOD_LABELS[movement.method] },
        { label: "Registró", value: movement.createdByName },
        { label: "Nota", value: movement.note ?? "—" },
        ...(movement.originHref
          ? [
              {
                label: "Origen",
                value: (
                  <Link
                    to={movement.originHref}
                    className="inline-flex min-h-11 items-center gap-1 text-brand-600 underline dark:text-brand-400"
                  >
                    {movement.originLabel}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </Link>
                ),
              },
            ]
          : []),
      ],
      actions: [],
    }))}
    header={
      <tr>
        <th className={HEADER}>Hora</th>
        <th className={HEADER}>Tipo</th>
        <th className={HEADER}>Método</th>
        <th className={HEADER}>Origen</th>
        <th className={HEADER}>Registró</th>
        <th className={HEADER}>Nota</th>
        <th className={HEADER}>Monto</th>
      </tr>
    }
  >
    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
      {pageItems.map((movement) => (
        <tr key={movement.id}>
          <td className="px-5 py-4 text-sm text-gray-500 tabular-nums dark:text-gray-400">
            {formatTime(movement.createdAt)}
          </td>
          <td className="px-5 py-4">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
              {movement.type === "income" ? (
                <ArrowUpCircle className="size-4 text-success-500" aria-hidden />
              ) : (
                <ArrowDownCircle className="size-4 text-error-500" aria-hidden />
              )}
              {movement.type === "income" ? "Ingreso" : "Egreso"}
            </span>
          </td>
          <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">
            {METHOD_LABELS[movement.method]}
          </td>
          <td className="px-5 py-4 text-sm">
            {movement.originHref ? (
              <Link
                to={movement.originHref}
                className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline dark:text-brand-400"
              >
                {movement.originLabel}
                <ExternalLink className="size-3.5" aria-hidden />
              </Link>
            ) : (
              <span className="text-gray-600 dark:text-gray-300">{movement.originLabel}</span>
            )}
          </td>
          <td className="px-5 py-4 text-sm text-gray-600 dark:text-gray-300">
            {movement.createdByName}
          </td>
          <td className="px-5 py-4 text-sm text-gray-500 dark:text-gray-400">
            {movement.note ?? "—"}
          </td>
          <td
            className={`px-5 py-3 text-sm font-semibold tabular-nums ${amountTone(movement)}`}
          >
            {signedAmount(movement)}
          </td>
        </tr>
      ))}
    </tbody>
  </DataTable>
);
