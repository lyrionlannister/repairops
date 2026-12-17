import type { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";
import type { WhatsappCredentials } from "./whatsapp-credentials.types.js";

export interface TemplateStore {
  findAll(): Promise<WhatsappTemplateCatalogEntry[]>;
  findById(id: string): Promise<WhatsappTemplateCatalogEntry | null>;
  findByKeyAndLanguage(key: string, language: string): Promise<WhatsappTemplateCatalogEntry | null>;
  findByMetaNameAndLanguage(metaName: string, language: string): Promise<WhatsappTemplateCatalogEntry | null>;
  create(data: Partial<WhatsappTemplateCatalogEntry>): Promise<WhatsappTemplateCatalogEntry>;
  update(id: string, data: Partial<WhatsappTemplateCatalogEntry>): Promise<WhatsappTemplateCatalogEntry | null>;
  delete(id: string): Promise<boolean>;
}

// Dónde viven las plantillas (plataforma o un taller), con qué credenciales
// se habla con Meta y bajo qué prefijo se guardan sus archivos.
export interface TemplateScope {
  store: TemplateStore;
  credentials: WhatsappCredentials;
  mediaScope: string;
}
