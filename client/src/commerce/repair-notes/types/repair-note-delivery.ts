import type { RepairNoteStatus } from "./repair-notes";

export type DeliveryMethod = "efectivo" | "tarjeta" | "transferencia" | "credito";

export type DeliveryPaymentLine = { method: DeliveryMethod; amount: string; dueDate?: string };

export interface NotePaymentRow {
  kind: "advance" | "delivery";
  amount: string | number;
}

export interface StatusChoice {
  status: RepairNoteStatus;
  isEdit: boolean;
  canDeliver: boolean;
}

export type UncollectedChoice = "collect" | "skip";
