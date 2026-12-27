import { sumCents, toCents } from "@common/utils/money";
import type { RepairNoteFormData } from "../types/repair-notes";
import type { NotePaymentRow } from "../types/repair-note-delivery";

export const formBalanceCents = (
  form: Pick<RepairNoteFormData, "totalValue" | "requiresAdvance" | "advanceValue">,
): number =>
  Math.max(0, toCents(form.totalValue) - (form.requiresAdvance ? toCents(form.advanceValue) : 0));

export const uncollectedCents = (
  totalValue: string | number,
  payments: NotePaymentRow[],
): number => Math.max(0, toCents(totalValue) - sumCents(payments.map((payment) => payment.amount)));
