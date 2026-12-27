import { CheckCircle2, HandCoins, Wrench, type LucideIcon } from "lucide-react";
import type { RepairNoteStatus } from "../types/repair-notes";

const ICONS: Partial<Record<RepairNoteStatus, LucideIcon>> = {
  in_repair: Wrench,
  done: CheckCircle2,
  delivered: HandCoins,
};

export const nextStatusIcon = (status: RepairNoteStatus): LucideIcon => ICONS[status] ?? Wrench;
