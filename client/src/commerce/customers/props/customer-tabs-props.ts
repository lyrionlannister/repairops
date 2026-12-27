import type { HistoryRow } from "../types/customer-history-card";

export interface CustomerHistoryListProps {
  rows: HistoryRow[];
  empty: string;
}

export interface CustomerBalanceBarProps {
  balance: number;
  available: number;
  onRegisterPayment: () => void;
}
