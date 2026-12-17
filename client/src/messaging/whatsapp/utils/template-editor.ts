import type {
  TemplateButton,
  TemplateComponent,
  TemplateHeaderValue,
  TemplateScope,
  WhatsappTemplate,
  WhatsappTemplatePayload,
} from "../types/whatsapp-template";
import type {
  TemplateButtonForm,
  TemplateButtonKind,
  TemplateEditorForm,
  TemplateHeaderKind,
} from "../types/template-editor";

const PARAM_PATTERN = /\{\{\s*([^}]*?)\s*\}\}/g;

export const namedParams = (text: string): string[] => [...new Set([...text.matchAll(PARAM_PATTERN)].map((m) => m[1] ?? ""))];

export const templatesHome = (scope: TemplateScope): string => (scope === "platform" ? "/platform/whatsapp" : "/messaging/whatsapp");

export const templatePaths = (scope: TemplateScope) => ({
  home: templatesHome(scope),
  create: `${templatesHome(scope)}/templates/new`,
  edit: (id: string) => `${templatesHome(scope)}/templates/${id}/edit`,
  import: `${templatesHome(scope)}/templates/import`,
});

export const HEADER_KIND_OPTIONS: { value: TemplateHeaderKind; label: string }[] = [
  { value: "NONE", label: "Sin encabezado" },
  { value: "TEXT", label: "Texto" },
  { value: "IMAGE", label: "Imagen" },
  { value: "VIDEO", label: "Video" },
  { value: "DOCUMENT", label: "Documento (PDF)" },
  { value: "LOCATION", label: "Ubicación" },
];

export const HEADER_ACCEPT: Partial<Record<TemplateHeaderKind, string>> = {
  IMAGE: "image/jpeg,image/png",
  VIDEO: "video/mp4,video/3gpp",
  DOCUMENT: "application/pdf",
};

export const BUTTON_KIND_OPTIONS: { value: TemplateButtonKind; label: string }[] = [
  { value: "QUICK_REPLY", label: "Respuesta rápida" },
  { value: "URL", label: "Abrir enlace" },
  { value: "PHONE_NUMBER", label: "Llamar" },
  { value: "COPY_CODE", label: "Copiar código" },
];

export const MAX_TEMPLATE_BUTTONS = 10;

export const EMPTY_BUTTON: TemplateButtonForm = { type: "QUICK_REPLY", text: "", url: "", urlExample: "", phoneNumber: "", code: "" };

export const EMPTY_TEMPLATE_FORM: TemplateEditorForm = {
  key: "",
  metaName: "",
  category: "UTILITY",
  language: "es_MX",
  headerKind: "NONE",
  headerText: "",
  headerHandle: "",
  headerValue: null,
  location: { latitude: "", longitude: "", name: "", address: "" },
  bodyText: "",
  examples: {},
  footerText: "",
  buttons: [],
  securityRecommendation: true,
  codeExpirationMinutes: "10",
  otpButtonText: "Copiar código",
};

export const templateVariables = (form: TemplateEditorForm): string[] => [
  ...new Set([...(form.headerKind === "TEXT" ? namedParams(form.headerText) : []), ...namedParams(form.bodyText)]),
];

const examplesFor = (text: string, examples: Record<string, string>) =>
  namedParams(text).map((name) => ({ param_name: name, example: examples[name] ?? "" }));

function headerComponent(form: TemplateEditorForm): TemplateComponent[] {
  if (form.headerKind === "NONE") return [];
  if (form.headerKind === "TEXT") {
    const params = examplesFor(form.headerText, form.examples);
    return [{ type: "HEADER", format: "TEXT", text: form.headerText, ...(params.length ? { example: { header_text_named_params: params } } : {}) }];
  }
  if (form.headerKind === "LOCATION") return [{ type: "HEADER", format: "LOCATION" }];
  return [{ type: "HEADER", format: form.headerKind, ...(form.headerHandle ? { example: { header_handle: [form.headerHandle] } } : {}) }];
}

function buttonOf(button: TemplateButtonForm): TemplateButton {
  switch (button.type) {
    case "URL":
      return { type: "URL", text: button.text, url: button.url, ...(namedParams(button.url).length ? { example: [button.urlExample] } : {}) };
    case "PHONE_NUMBER":
      return { type: "PHONE_NUMBER", text: button.text, phone_number: button.phoneNumber };
    case "COPY_CODE":
      return { type: "COPY_CODE", example: button.code };
    default:
      return { type: "QUICK_REPLY", text: button.text };
  }
}

function headerValueOf(form: TemplateEditorForm): TemplateHeaderValue | null {
  if (form.headerKind === "LOCATION") {
    const { latitude, longitude, name, address } = form.location;
    return {
      kind: "location",
      latitude: Number(latitude),
      longitude: Number(longitude),
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(address.trim() ? { address: address.trim() } : {}),
    };
  }
  return form.headerKind in HEADER_ACCEPT ? form.headerValue : null;
}

export function formToPayload(form: TemplateEditorForm): WhatsappTemplatePayload {
  const identity = { key: form.key, metaName: form.metaName, category: form.category, language: form.language };
  if (form.category === "AUTHENTICATION") {
    const minutes = Number(form.codeExpirationMinutes);
    return {
      ...identity,
      headerValue: null,
      components: [
        { type: "BODY", add_security_recommendation: form.securityRecommendation },
        ...(form.codeExpirationMinutes.trim() ? [{ type: "FOOTER" as const, code_expiration_minutes: minutes }] : []),
        { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", ...(form.otpButtonText.trim() ? { text: form.otpButtonText } : {}) }] },
      ],
    };
  }
  const bodyParams = examplesFor(form.bodyText, form.examples);
  return {
    ...identity,
    headerValue: headerValueOf(form),
    components: [
      ...headerComponent(form),
      { type: "BODY", text: form.bodyText, ...(bodyParams.length ? { example: { body_text_named_params: bodyParams } } : {}) },
      ...(form.footerText.trim() ? [{ type: "FOOTER" as const, text: form.footerText }] : []),
      ...(form.buttons.length ? [{ type: "BUTTONS" as const, buttons: form.buttons.map(buttonOf) }] : []),
    ],
  };
}

const examplesOf = (params: { param_name: string; example: string }[] | undefined): Record<string, string> =>
  Object.fromEntries((params ?? []).map((param) => [param.param_name, param.example]));

function buttonFormOf(button: TemplateButton): TemplateButtonForm | null {
  switch (button.type) {
    case "URL":
      return { ...EMPTY_BUTTON, type: "URL", text: button.text, url: button.url, urlExample: button.example?.[0] ?? "" };
    case "PHONE_NUMBER":
      return { ...EMPTY_BUTTON, type: "PHONE_NUMBER", text: button.text, phoneNumber: button.phone_number };
    case "COPY_CODE":
      return { ...EMPTY_BUTTON, type: "COPY_CODE", code: button.example };
    case "QUICK_REPLY":
      return { ...EMPTY_BUTTON, text: button.text };
    default:
      return null;
  }
}

export function templateToForm(template: WhatsappTemplate): TemplateEditorForm {
  const form: TemplateEditorForm = {
    ...EMPTY_TEMPLATE_FORM,
    key: template.key,
    metaName: template.metaName,
    category: template.category,
    language: template.language,
    headerValue: template.headerValue,
  };
  for (const component of template.components) {
    if (component.type === "HEADER") {
      form.headerKind = component.format;
      form.headerText = component.text ?? "";
      form.headerHandle = component.example?.header_handle?.[0] ?? "";
      form.examples = { ...form.examples, ...examplesOf(component.example?.header_text_named_params) };
    } else if (component.type === "BODY") {
      form.bodyText = component.text ?? "";
      form.securityRecommendation = component.add_security_recommendation ?? false;
      form.examples = { ...form.examples, ...examplesOf(component.example?.body_text_named_params) };
    } else if (component.type === "FOOTER") {
      form.footerText = component.text ?? "";
      form.codeExpirationMinutes = component.code_expiration_minutes ? String(component.code_expiration_minutes) : "";
    } else {
      const otp = component.buttons.find((button) => button.type === "OTP");
      if (otp?.type === "OTP") form.otpButtonText = otp.text ?? "";
      form.buttons = component.buttons.flatMap((button) => buttonFormOf(button) ?? []);
    }
  }
  if (template.headerValue?.kind === "location") {
    const { latitude, longitude, name, address } = template.headerValue;
    form.location = { latitude: String(latitude), longitude: String(longitude), name: name ?? "", address: address ?? "" };
  }
  return form;
}

export const fillExamples = (text: string, examples: Record<string, string>): string =>
  text.replace(PARAM_PATTERN, (_match, name: string) => examples[name.trim()] || `{{${name.trim()}}}`);

export const headerFileName = (value: TemplateHeaderValue | null): string | null => (value?.kind === "media" ? value.fileName : null);
