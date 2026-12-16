import type { WhatsappTemplate } from "../types/whatsapp-template";

export interface TemplateImportListProps {
  templates: WhatsappTemplate[];
  selected: Set<string>;
  disabled: boolean;
  onToggle: (id: string) => void;
}
