import type { RecordView } from "@common/types/record-view";

export type CustomerTab = "notes" | "debts" | "payments" | "sales" | "layaways" | "profile";

export interface HistoryRow {
  key: string;
  href: string;
  title: string;
  subtitle: string;
  amount: string;
  badge?: RecordView["badge"];
}
