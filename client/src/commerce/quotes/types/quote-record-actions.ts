import type { QuoteStatus } from "./quotes";

export interface QuoteRecordActions {
  canEdit: boolean;
  canDelete: boolean;
  onOpen: (path: string) => void;
  onStatusChange: (id: string, status: Exclude<QuoteStatus, "pending">) => void;
  onRequestDelete: (id: string) => void;
}
