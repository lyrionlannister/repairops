import type { TemplateHeaderFormat, TemplateHeaderValue, WhatsappTemplateCategory } from "./whatsapp-template";

export type TemplateHeaderKind = "NONE" | TemplateHeaderFormat;

export type TemplateButtonKind = "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | "COPY_CODE";

export interface TemplateButtonForm {
  type: TemplateButtonKind;
  text: string;
  url: string;
  urlExample: string;
  phoneNumber: string;
  code: string;
}

export interface TemplateLocationForm {
  latitude: string;
  longitude: string;
  name: string;
  address: string;
}

export interface TemplateEditorForm {
  key: string;
  metaName: string;
  category: WhatsappTemplateCategory;
  language: string;
  headerKind: TemplateHeaderKind;
  headerText: string;
  headerHandle: string;
  headerValue: TemplateHeaderValue | null;
  location: TemplateLocationForm;
  bodyText: string;
  examples: Record<string, string>;
  footerText: string;
  buttons: TemplateButtonForm[];
  securityRecommendation: boolean;
  codeExpirationMinutes: string;
  otpButtonText: string;
}

export type TemplateEditorField = <K extends keyof TemplateEditorForm>(field: K, value: TemplateEditorForm[K]) => void;
