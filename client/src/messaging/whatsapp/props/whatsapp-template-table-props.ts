import type { WhatsappTemplate } from "../types/whatsapp-template";

export interface WhatsappTemplateTableProps {
  templates: WhatsappTemplate[];
  editable: boolean;
  onEdit: (template: WhatsappTemplate) => void;
  onDelete: (template: WhatsappTemplate) => void;
}
