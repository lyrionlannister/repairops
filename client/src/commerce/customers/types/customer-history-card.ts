import type { ReactNode } from "react";

export type Tab = "notes" | "sales" | "layaways";

export interface HistoryRow {
  key: string;
  href: string;
  title: string;
  cells: ReactNode[];
}
