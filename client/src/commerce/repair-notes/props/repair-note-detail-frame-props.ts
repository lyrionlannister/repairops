import type { ReactNode } from "react";

export interface RepairNoteDetailFrameProps {
  rows: ReactNode;
  footer?: ReactNode;
  service: ReactNode;
  actions: ReactNode;
}

export interface RepairNoteDetailRowProps {
  label: ReactNode;
  last?: boolean;
  children: ReactNode;
}

export interface RepairNoteDetailCheckProps {
  included?: boolean;
  children: ReactNode;
}
