import type { CashSummary } from "../types/cash";
import type { CashShiftInfo } from "../types/cash-page";

export interface CashSummaryBarProps {
  shift: CashShiftInfo;
  summary: CashSummary | null;
  amountsHidden: boolean;
  onIncome: () => void;
  onExpense: () => void;
  onClose: () => void;
}
