import type { RepairNoteStatus } from "../types/repair-notes";

export interface RepairNoteStatusSectionProps {
  status: RepairNoteStatus;
  saving: boolean;
  isEdit: boolean;
  canDeliver: boolean;
  onStatusChange: (status: RepairNoteStatus) => void;
}
