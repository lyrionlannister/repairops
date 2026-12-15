import type { WorkflowStepContent } from "../lib/types";

export const workflowSteps: WorkflowStepContent[] = [
  {
    icon: "smartphone",
    title: "Recibes el equipo",
    description:
      "Abres la nota de servicio con la falla, los accesorios y el anticipo. El cliente recibe su comprobante.",
  },
  {
    icon: "wrench",
    title: "Diagnosticas y reparas",
    description:
      "El técnico actualiza el estatus y las refacciones usadas se descuentan del inventario automáticamente.",
  },
  {
    icon: "message-circle",
    title: "El cliente se entera solo",
    description:
      "Cada cambio de estatus avisa por WhatsApp Business oficial. Menos llamadas preguntando si ya quedó.",
  },
  {
    icon: "wallet",
    title: "Entregas y cobras",
    description:
      "El saldo se cobra en caja, la nota se cierra y todo queda en el historial del cliente.",
  },
];
