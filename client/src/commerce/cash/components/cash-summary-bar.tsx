import type { FC } from "react";
import { ArrowDownCircle, ArrowUpCircle, Lock } from "lucide-react";
import { Button } from "@ui/button/button";
import { formatMoney, formatTime } from "../utils/format";
import type { CashSummaryBarProps } from "../props/cash-summary-bar-props";

export const CashSummaryBar: FC<CashSummaryBarProps> = ({
  shift,
  summary,
  amountsHidden,
  onIncome,
  onExpense,
  onClose,
}) => (
  <section
    aria-label="Turno en curso"
    className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 md:flex-row md:items-center md:justify-between dark:border-gray-800 dark:bg-white/3"
  >
    <div>
      <p className="text-xs text-gray-600 dark:text-gray-300">
        Neto del turno · abierta desde {formatTime(shift.openedAt)}
      </p>
      <p className="text-2xl font-semibold text-gray-800 tabular-nums dark:text-white/90">
        {amountsHidden ? "Oculto hasta el corte" : formatMoney(summary?.net)}
      </p>
    </div>
    <div className="grid grid-cols-2 gap-2 md:flex">
      <Button variant="outline" onClick={onIncome} className="min-h-11">
        <ArrowUpCircle className="size-4 text-success-500" />
        Ingreso
      </Button>
      <Button variant="outline" onClick={onExpense} className="min-h-11">
        <ArrowDownCircle className="size-4 text-error-500" />
        Egreso
      </Button>
      <Button variant="primary" onClick={onClose} className="col-span-2 min-h-11">
        <Lock className="size-4" />
        Hacer corte
      </Button>
    </div>
  </section>
);
