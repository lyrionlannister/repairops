export type WhatsappTemplateCategory = "UTILITY" | "MARKETING" | "AUTHENTICATION";

export type WhatsappTemplateStatusValue =
  "PENDING" | "APPROVED" | "REJECTED" | "PAUSED" | "DISABLED";

export type TemplateHeaderFormat = "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | "LOCATION";

export type TemplateNamedParamExample = { param_name: string; example: string };

export type TemplateHeaderComponent = {
  type: "HEADER";
  format: TemplateHeaderFormat;
  text?: string;
  example?: { header_text_named_params?: TemplateNamedParamExample[]; header_handle?: string[] };
};

export type TemplateBodyComponent = {
  type: "BODY";
  text?: string;
  example?: { body_text_named_params?: TemplateNamedParamExample[] };
  add_security_recommendation?: boolean;
};

export type TemplateFooterComponent = {
  type: "FOOTER";
  text?: string;
  code_expiration_minutes?: number;
};

export type TemplateButton =
  | { type: "QUICK_REPLY"; text: string }
  | { type: "URL"; text: string; url: string; example?: string[] }
  | { type: "PHONE_NUMBER"; text: string; phone_number: string }
  | { type: "COPY_CODE"; example: string }
  | { type: "OTP"; otp_type: "COPY_CODE"; text?: string };

export type TemplateButtonsComponent = { type: "BUTTONS"; buttons: TemplateButton[] };

export type TemplateComponent =
  | TemplateHeaderComponent
  | TemplateBodyComponent
  | TemplateFooterComponent
  | TemplateButtonsComponent;

export type TemplateHeaderValue =
  | { kind: "media"; storageKey: string; mimeType: string; fileName: string }
  | { kind: "location"; latitude: number; longitude: number; name?: string; address?: string };

export type TemplateDefinition = {
  metaName: string;
  category: WhatsappTemplateCategory;
  language: string;
  components: TemplateComponent[];
};
