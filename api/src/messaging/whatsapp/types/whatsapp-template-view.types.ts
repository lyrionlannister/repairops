import type { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";
import type { WhatsappTemplateStatus } from "../entities/whatsapp-template-status.entity.js";

export type WhatsappTemplateView = WhatsappTemplateCatalogEntry & { sync: WhatsappTemplateStatus | null };

export interface TenantTemplateList {
  editable: boolean;
  templates: WhatsappTemplateView[];
}
