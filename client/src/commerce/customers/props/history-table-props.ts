import type { HistoryRow } from "../types/customer-history-card";

export interface HistoryTableProps {
  head: string[];
  empty: string;
  rows: HistoryRow[];
}
