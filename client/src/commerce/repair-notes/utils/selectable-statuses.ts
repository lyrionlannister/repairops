import type { RepairNoteStatus } from "../types/repair-notes";
import type { StatusChoice } from "../types/repair-note-delivery";

const OPEN_STATUSES: RepairNoteStatus[] = ["received", "in_repair", "done"];

export const selectableStatuses = ({ status, isEdit, canDeliver }: StatusChoice): RepairNoteStatus[] => {
  if (!isEdit) return canDeliver ? [...OPEN_STATUSES, "delivered"] : OPEN_STATUSES;
  return status === "delivered"
    ? [...OPEN_STATUSES, "delivered", "cancelled"]
    : [...OPEN_STATUSES, "cancelled"];
};
