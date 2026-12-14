export interface TemplateTrigger {
  event: string;
  label: string;
  variables: string[];
}

export const TEMPLATE_TRIGGERS: readonly TemplateTrigger[] = [
  {
    event: "repair_note.status_changed_to_terminada",
    label: "Equipo listo para recoger",
    variables: ["nombre", "modelo"],
  },
];

export const findTemplateTrigger = (event: string): TemplateTrigger | undefined =>
  TEMPLATE_TRIGGERS.find((trigger) => trigger.event === event);
