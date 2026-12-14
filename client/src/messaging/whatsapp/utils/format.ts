import type { WhatsappTemplateSyncStatus } from "../types/whatsapp-templates";
import type { WhatsappTemplateCatalogEntryRow, WhatsappTemplateCategory } from "../types/whatsapp-template-catalog";
import type { CatalogFormData } from "../types/format";
import type { ConnectAccountField } from "../types/connect-account-modal";

export const EMPTY_CONNECT_FORM = {
  wabaId: "",
  phoneNumberId: "",
  accessToken: "",
  appId: "",
  appSecret: "",
  webhookVerifyToken: "",
};

export const whatsappWebhookUrl = (): string => `${window.location.origin}/api/v1/whatsapp/webhook`;

export const CONNECT_ACCOUNT_FIELDS: ConnectAccountField[] = [
  { key: "wabaId", label: "WABA ID", secret: false },
  { key: "phoneNumberId", label: "Phone Number ID", secret: false },
  { key: "accessToken", label: "Access Token", secret: true, hint: "Token de sistema permanente" },
  { key: "appId", label: "App ID de Meta", secret: false },
  { key: "appSecret", label: "App Secret", secret: true, hint: "Configuración básica de la app en Meta" },
  {
    key: "webhookVerifyToken",
    label: "Token de verificación del webhook",
    secret: true,
    hint: "Mínimo 16 caracteres. El mismo que pongas en Meta al configurar el webhook",
  },
];

export const EMPTY_CATALOG_FORM = {
  key: "",
  metaName: "",
  category: "UTILITY" as WhatsappTemplateCategory,
  language: "es_MX",
  text: "",
  variablesText: "",
};

export const CATEGORY_OPTIONS: { value: WhatsappTemplateCategory; label: string }[] = [
  { value: "UTILITY", label: "Utilidad" },
  { value: "MARKETING", label: "Marketing" },
  { value: "AUTHENTICATION", label: "Autenticación" },
];

export const STATUS_BADGE: Record<WhatsappTemplateSyncStatus, { label: string; color: "success" | "warning" | "error" }> = {
  APPROVED: { label: "Aprobada", color: "success" },
  PENDING: { label: "Pendiente de Meta", color: "warning" },
  REJECTED: { label: "Rechazada", color: "error" },
};

export const parseVariables = (variablesText: string): string[] =>
  variablesText
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
export const entryToCatalogForm = (entry: WhatsappTemplateCatalogEntryRow): CatalogFormData => ({
  key: entry.key,
  metaName: entry.metaName,
  category: entry.category,
  language: entry.language,
  text: entry.text,
  variablesText: entry.variables.join(", "),
});

export const formatSyncedAt = (value: string | null | undefined): string => (value ? new Date(value).toLocaleString() : "—");
