import { Ban, Eye, Pencil, Printer, Trash2 } from "lucide-react";
import type { RecordAction, RecordView } from "@common/types/record-view";
import { NEXT_STATUS, STATUS_CONFIG } from "../hooks/use-repair-notes";
import type { NoteRecordActions } from "../types/note-record-actions";
import type { RepairNoteRecord } from "../types/repair-notes";
import { describeDevices } from "./devices";
import { formatCurrency, formatDate } from "./format";
import { nextStatusIcon } from "./next-status-icon";

const actionsFor = (note: RepairNoteRecord, options: NoteRecordActions): RecordAction[] => {
  const path = `/commerce/repair-notes/${note.id}`;
  const next = options.canEdit ? NEXT_STATUS[note.status] : undefined;
  const actions: RecordAction[] = [];
  if (next) {
    actions.push({
      key: "advance",
      label: next.label,
      icon: nextStatusIcon(next.status),
      tone: "primary",
      disabled: options.advancingId === note.id,
      onSelect: () => options.onAdvance(note),
    });
  }
  actions.push(
    { key: "view", label: "Ver nota", icon: Eye, onSelect: () => options.onOpen(path) },
    { key: "print", label: "Imprimir", icon: Printer, onSelect: () => options.onOpen(`${path}/print`) },
  );
  if (!options.canEdit) return actions;
  if (note.status !== "cancelled") {
    actions.push({ key: "edit", label: "Editar", icon: Pencil, onSelect: () => options.onOpen(`${path}/edit`) });
  }
  if (options.canCancel && note.status !== "delivered" && note.status !== "cancelled") {
    actions.push({ key: "cancel", label: "Cancelar nota", icon: Ban, tone: "danger", onSelect: () => options.onRequestCancel(note.id) });
  }
  if (options.canDelete && note.status !== "done" && note.status !== "delivered") {
    actions.push({ key: "delete", label: "Eliminar", icon: Trash2, tone: "danger", onSelect: () => options.onRequestDelete(note.id) });
  }
  return actions;
};

export const toNoteRecord = (note: RepairNoteRecord, options: NoteRecordActions): RecordView => {
  const devices = describeDevices(note.devices);
  return {
    id: note.id,
    title: note.customerName,
    subtitle: `#${note.controlNumber} · ${devices}`,
    amount: formatCurrency(Number(note.totalValue)),
    badge: STATUS_CONFIG[note.status],
    details: [
      { label: "Equipo", value: devices },
      { label: "Teléfono", value: note.contactNumber || "—" },
      { label: "Recibido", value: formatDate(note.receivedAt) },
      { label: "Entrega", value: formatDate(note.deliveryDate) },
      { label: "Total", value: formatCurrency(Number(note.totalValue)) },
    ],
    actions: actionsFor(note, options),
  };
};
