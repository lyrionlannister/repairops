export interface TemplateTrigger {
  event: string;
  label: string;
  variables: string[];
}

const NOTE_VARIABLES = ["nombre", "nota", "modelo", "taller"];

export const TEMPLATE_TRIGGERS: readonly TemplateTrigger[] = [
  { event: "repair_note.status_changed_to_recibida", label: "Equipo recibido", variables: NOTE_VARIABLES },
  { event: "repair_note.status_changed_to_en_reparacion", label: "Equipo en reparación", variables: NOTE_VARIABLES },
  { event: "repair_note.status_changed_to_terminada", label: "Equipo listo para recoger", variables: NOTE_VARIABLES },
  { event: "repair_note.status_changed_to_cancelada", label: "Nota cancelada", variables: NOTE_VARIABLES },
];

// "delivered" no tiene evento: la entrega es presencial y el cliente ya está en el taller.
const NOTE_STATUS_EVENTS: Record<string, string> = {
  received: "repair_note.status_changed_to_recibida",
  in_repair: "repair_note.status_changed_to_en_reparacion",
  done: "repair_note.status_changed_to_terminada",
  cancelled: "repair_note.status_changed_to_cancelada",
};

export const findTemplateTrigger = (event: string): TemplateTrigger | undefined =>
  TEMPLATE_TRIGGERS.find((trigger) => trigger.event === event);

export const noteStatusEvent = (status: string): string | null => NOTE_STATUS_EVENTS[status] ?? null;
