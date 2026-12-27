import type { FilterChipOption } from "@common/types/filter-chips";
import type { CashMovementRow } from "../types/cash-page";
import type { CashMovementType } from "../types/cash";
import { METHOD_LABELS, formatMoney } from "./format";

export const MOVEMENT_TYPE_OPTIONS: Array<FilterChipOption<CashMovementType | "all">> = [
  { value: "all", label: "Todos" },
  { value: "income", label: "Ingresos" },
  { value: "expense", label: "Egresos" },
];

export const signedAmount = (movement: CashMovementRow): string =>
  movement.amount === null
    ? "Oculto"
    : `${movement.type === "income" ? "+" : "−"}${formatMoney(movement.amount)}`;

export const amountTone = (movement: CashMovementRow): string => {
  if (movement.amount === null) return "text-gray-500 dark:text-gray-400";
  return movement.type === "income"
    ? "text-success-600 dark:text-success-400"
    : "text-error-600 dark:text-error-400";
};

export const movementSubtitle = (movement: CashMovementRow, time: string): string =>
  [time, METHOD_LABELS[movement.method], movement.note].filter(Boolean).join(" · ");
