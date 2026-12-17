export type WhatsappTemplateCategory = "UTILITY" | "MARKETING" | "AUTHENTICATION";

export type WhatsappTemplateStatusValue = "PENDING" | "APPROVED" | "REJECTED" | "PAUSED" | "DISABLED";

export type TemplateHeaderFormat = "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | "LOCATION";

export type TemplateScope = "platform" | "tenant";

export interface TemplateNamedParamExample {
  param_name: string;
  example: string;
}

export interface TemplateHeaderComponent {
  type: "HEADER";
  format: TemplateHeaderFormat;
  text?: string;
  example?: { header_text_named_params?: TemplateNamedParamExample[]; header_handle?: string[] };
}

export interface TemplateBodyComponent {
  type: "BODY";
  text?: string;
  example?: { body_text_named_params?: TemplateNamedParamExample[] };
  add_security_recommendation?: boolean;
}

export interface TemplateFooterComponent {
  type: "FOOTER";
  text?: string;
  code_expiration_minutes?: number;
}

export type TemplateButton =
  | { type: "QUICK_REPLY"; text: string }
  | { type: "URL"; text: string; url: string; example?: string[] }
  | { type: "PHONE_NUMBER"; text: string; phone_number: string }
  | { type: "COPY_CODE"; example: string }
  | { type: "OTP"; otp_type: "COPY_CODE"; text?: string };

export interface TemplateButtonsComponent {
  type: "BUTTONS";
  buttons: TemplateButton[];
}

export type TemplateComponent =
  | TemplateHeaderComponent
  | TemplateBodyComponent
  | TemplateFooterComponent
  | TemplateButtonsComponent;

export type TemplateHeaderValue =
  | { kind: "media"; storageKey: string; mimeType: string; fileName: string }
  | { kind: "location"; latitude: number; longitude: number; name?: string; address?: string };

export interface WhatsappTemplateSync {
  id: string;
  status: WhatsappTemplateStatusValue;
  rejectedReason: string | null;
  qualityScore: string | null;
  lastSyncedAt: string | null;
}

export interface WhatsappTemplate {
  id: string;
  key: string;
  metaName: string;
  category: WhatsappTemplateCategory;
  language: string;
  components: TemplateComponent[];
  headerValue: TemplateHeaderValue | null;
  importedFromId: string | null;
  sync: WhatsappTemplateSync | null;
}

export interface WhatsappTemplateList {
  editable: boolean;
  templates: WhatsappTemplate[];
}

export interface WhatsappTemplatePayload {
  key?: string;
  metaName?: string;
  category?: WhatsappTemplateCategory;
  language?: string;
  components: TemplateComponent[];
  headerValue: TemplateHeaderValue | null;
}

export interface PreparedTemplateHeader {
  headerHandle: string;
  headerValue: TemplateHeaderValue;
}

export interface TemplateImportFailure {
  key: string;
  language: string;
  error: string;
}

export interface TemplateImportResult {
  imported: WhatsappTemplate[];
  failed: TemplateImportFailure[];
}

export interface TemplateTriggerUsage {
  event: string;
  label: string;
  variables: string[];
  usage: { catalogEntryId: string; enabled: boolean } | null;
}

export interface TemplateUsageList {
  triggers: TemplateTriggerUsage[];
  candidates: WhatsappTemplate[];
}
