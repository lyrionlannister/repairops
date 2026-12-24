import type { TemplateScope } from "../types/whatsapp-template";

export interface WhatsappTemplatesSectionProps {
  scope: TemplateScope;
  title: string;
  description: string;
  readOnlyNotice?: string;
}
