import { STATUS_BADGE } from "./format";
import type { WhatsappTemplate } from "../types/whatsapp-template";

export const usageOptions = (candidates: WhatsappTemplate[]) =>
  candidates.map((template) => ({
    value: template.id,
    label: `${template.key} (${template.language}) · ${template.sync ? STATUS_BADGE[template.sync.status].label : "Sin registrar"}`,
  }));
