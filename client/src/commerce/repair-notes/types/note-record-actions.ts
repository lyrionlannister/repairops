import type { RepairNoteRecord } from "./repair-notes";

export interface NoteRecordActions {
  canEdit: boolean;
  canCancel: boolean;
  canDelete: boolean;
  advancingId: string | null;
  onAdvance: (note: RepairNoteRecord) => void;
  onOpen: (path: string) => void;
  onRequestCancel: (id: string) => void;
  onRequestDelete: (id: string) => void;
}
