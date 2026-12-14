import type { TemplateComponent, WhatsappTemplateCategory } from "../types/whatsapp-template.types.js";

// Límites de Meta para plantillas (Graph API, verificados el 2026-12-13).
export const TEMPLATE_LIMITS = {
  metaName: 512,
  headerText: 60,
  bodyText: 1024,
  footerText: 60,
  buttons: 10,
  buttonText: 25,
  urlButtons: 2,
  url: 2000,
  phoneButtons: 1,
  phoneNumber: 20,
  copyCodeButtons: 1,
  copyCodeExample: 15,
  codeExpirationMinutes: 90,
} as const;

const PARAM_PATTERN = /\{\{\s*([^}]*?)\s*\}\}/g;
const PARAM_NAME = /^[a-z][a-z0-9_]*$/;
const HEADER_FORMATS = ["TEXT", "IMAGE", "VIDEO", "DOCUMENT", "LOCATION"];
const MEDIA_FORMATS = ["IMAGE", "VIDEO", "DOCUMENT"];
const COMPONENT_TYPES = ["HEADER", "BODY", "FOOTER", "BUTTONS"];

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

export function namedParams(text: string): string[] {
  return [...text.matchAll(PARAM_PATTERN)].map((match) => match[1] ?? "");
}

function exampleNames(examples: unknown): Map<string, unknown> {
  const names = new Map<string, unknown>();
  if (!Array.isArray(examples)) return names;
  for (const example of examples) {
    if (isObject(example) && typeof example["param_name"] === "string") {
      names.set(example["param_name"], example["example"]);
    }
  }
  return names;
}

function paramErrors(label: string, text: string, examples: unknown): string[] {
  const errors: string[] = [];
  const provided = exampleNames(examples);
  for (const name of namedParams(text)) {
    if (!PARAM_NAME.test(name)) {
      errors.push(`${label}: la variable "{{${name}}}" debe usar minúsculas, números y guion bajo`);
      continue;
    }
    const example = provided.get(name);
    if (typeof example !== "string" || example.trim() === "") {
      errors.push(`${label}: falta el ejemplo de la variable "${name}"`);
    }
  }
  return errors;
}

function headerErrors(header: Loose): string[] {
  const format = header["format"];
  if (typeof format !== "string" || !HEADER_FORMATS.includes(format)) {
    return ["Encabezado: formato inválido"];
  }
  const example = isObject(header["example"]) ? header["example"] : {};
  if (format === "TEXT") {
    const text = header["text"];
    if (!isText(text, TEMPLATE_LIMITS.headerText)) {
      return [
        `Encabezado: el texto es obligatorio y admite hasta ${TEMPLATE_LIMITS.headerText} caracteres`,
      ];
    }
    if (namedParams(text).length > 1) return ["Encabezado: admite una sola variable"];
    return paramErrors("Encabezado", text, example["header_text_named_params"]);
  }
  if (MEDIA_FORMATS.includes(format)) {
    const handles = example["header_handle"];
    if (!Array.isArray(handles) || handles.length !== 1 || typeof handles[0] !== "string") {
      return ["Encabezado: sube el archivo de ejemplo"];
    }
  }
  return [];
}

function bodyErrors(body: Loose, category: WhatsappTemplateCategory): string[] {
  if (category === "AUTHENTICATION") {
    const flag = body["add_security_recommendation"];
    return flag === undefined || typeof flag === "boolean"
      ? []
      : ["Cuerpo: la recomendación de seguridad debe ser verdadero o falso"];
  }
  const text = body["text"];
  if (!isText(text, TEMPLATE_LIMITS.bodyText)) {
    return [
      `Cuerpo: el texto es obligatorio y admite hasta ${TEMPLATE_LIMITS.bodyText} caracteres`,
    ];
  }
  const example = isObject(body["example"]) ? body["example"] : {};
  return paramErrors("Cuerpo", text, example["body_text_named_params"]);
}

function footerErrors(footer: Loose, category: WhatsappTemplateCategory): string[] {
  if (category === "AUTHENTICATION") {
    const minutes = footer["code_expiration_minutes"];
    return Number.isInteger(minutes) &&
      (minutes as number) >= 1 &&
      (minutes as number) <= TEMPLATE_LIMITS.codeExpirationMinutes
      ? []
      : [`Pie: la vigencia del código va de 1 a ${TEMPLATE_LIMITS.codeExpirationMinutes} minutos`];
  }
  const text = footer["text"];
  if (!isText(text, TEMPLATE_LIMITS.footerText)) {
    return [`Pie: el texto es obligatorio y admite hasta ${TEMPLATE_LIMITS.footerText} caracteres`];
  }
  return namedParams(text).length > 0 ? ["Pie: no admite variables"] : [];
}

function buttonErrors(
  button: unknown,
  index: number,
  category: WhatsappTemplateCategory,
): string[] {
  const label = `Botón ${index + 1}`;
  if (!isObject(button)) return [`${label}: inválido`];
  const textError = `${label}: el texto es obligatorio y admite hasta ${TEMPLATE_LIMITS.buttonText} caracteres`;
  switch (button["type"]) {
    case "QUICK_REPLY":
      return isText(button["text"], TEMPLATE_LIMITS.buttonText) ? [] : [textError];
    case "URL": {
      const errors = isText(button["text"], TEMPLATE_LIMITS.buttonText) ? [] : [textError];
      const url = button["url"];
      if (!isText(url, TEMPLATE_LIMITS.url) || !/^https?:\/\//.test(url)) {
        return [...errors, `${label}: la URL debe empezar con http:// o https://`];
      }
      const params = namedParams(url);
      if (params.length === 0) return errors;
      const example = button["example"];
      if (params.length > 1 || params[0] !== "1" || !url.endsWith("{{1}}")) {
        errors.push(`${label}: la URL admite solo la variable {{1}} al final`);
      } else if (!Array.isArray(example) || !isText(example[0], TEMPLATE_LIMITS.url)) {
        errors.push(`${label}: falta la URL de ejemplo`);
      }
      return errors;
    }
    case "PHONE_NUMBER": {
      const errors = isText(button["text"], TEMPLATE_LIMITS.buttonText) ? [] : [textError];
      const phone = button["phone_number"];
      if (typeof phone !== "string" || !/^\+?\d{6,20}$/.test(phone)) {
        errors.push(`${label}: el teléfono debe tener solo dígitos, con + opcional`);
      }
      return errors;
    }
    case "COPY_CODE":
      return isText(button["example"], TEMPLATE_LIMITS.copyCodeExample)
        ? []
        : [
            `${label}: el código de ejemplo admite hasta ${TEMPLATE_LIMITS.copyCodeExample} caracteres`,
          ];
    case "OTP":
      if (category !== "AUTHENTICATION")
        return [`${label}: el botón de código solo va en plantillas de autenticación`];
      if (button["otp_type"] !== "COPY_CODE")
        return [`${label}: solo se admite el código para copiar`];
      return button["text"] === undefined || isText(button["text"], TEMPLATE_LIMITS.buttonText)
        ? []
        : [textError];
    default:
      return [`${label}: tipo inválido`];
  }
}

function buttonsErrors(component: Loose, category: WhatsappTemplateCategory): string[] {
  const buttons = component["buttons"];
  if (!Array.isArray(buttons) || buttons.length === 0 || buttons.length > TEMPLATE_LIMITS.buttons) {
    return [`Botones: agrega de 1 a ${TEMPLATE_LIMITS.buttons}`];
  }
  const errors = buttons.flatMap((button, index) => buttonErrors(button, index, category));
  const types = buttons.map((button) => (isObject(button) ? button["type"] : null));
  const count = (type: string) => types.filter((value) => value === type).length;
  if (count("URL") > TEMPLATE_LIMITS.urlButtons)
    errors.push(`Botones: máximo ${TEMPLATE_LIMITS.urlButtons} de URL`);
  if (count("PHONE_NUMBER") > TEMPLATE_LIMITS.phoneButtons)
    errors.push("Botones: máximo 1 de teléfono");
  if (count("COPY_CODE") > TEMPLATE_LIMITS.copyCodeButtons)
    errors.push("Botones: máximo 1 de copiar código");
  const quickReplies = types.flatMap((type, index) => (type === "QUICK_REPLY" ? [index] : []));
  const first = quickReplies[0];
  const last = quickReplies[quickReplies.length - 1];
  if (first !== undefined && last !== undefined && last - first + 1 !== quickReplies.length) {
    errors.push("Botones: las respuestas rápidas deben ir juntas");
  }
  if (category === "AUTHENTICATION" && (buttons.length !== 1 || types[0] !== "OTP")) {
    errors.push("Botones: una plantilla de autenticación lleva solo el botón de código");
  }
  return errors;
}

export function templateComponentErrors(
  category: WhatsappTemplateCategory,
  components: unknown,
): string[] {
  if (!Array.isArray(components) || components.length === 0) return ["Agrega al menos el cuerpo"];
  if (!components.every(isObject)) return ["Componentes inválidos"];
  const types = components.map((component) => component["type"]);
  if (types.some((type) => typeof type !== "string" || !COMPONENT_TYPES.includes(type))) {
    return ["Componentes: tipo inválido"];
  }
  if (new Set(types).size !== types.length) return ["Componentes: cada tipo va una sola vez"];
  if (!types.includes("BODY")) return ["Agrega el cuerpo"];
  if (category === "AUTHENTICATION") {
    if (types.includes("HEADER")) return ["Una plantilla de autenticación no lleva encabezado"];
    if (!types.includes("BUTTONS"))
      return ["Una plantilla de autenticación lleva el botón de código"];
  }

  return components.flatMap((component) => {
    switch (component["type"]) {
      case "HEADER":
        return headerErrors(component);
      case "BODY":
        return bodyErrors(component, category);
      case "FOOTER":
        return footerErrors(component, category);
      default:
        return buttonsErrors(component, category);
    }
  });
}

const MEDIA_KINDS: Record<string, string[]> = {
  IMAGE: ["image/jpeg", "image/png"],
  VIDEO: ["video/mp4", "video/3gpp"],
  DOCUMENT: ["application/pdf"],
};

export const headerMimeTypes = (): string[] => Object.values(MEDIA_KINDS).flat();

export const headerFormatOfMime = (mimeType: string): string | undefined =>
  Object.keys(MEDIA_KINDS).find((format) => MEDIA_KINDS[format]?.includes(mimeType));

// El archivo del encabezado tiene que haberse subido en el mismo ámbito
// (plataforma o el taller): así un taller nunca manda un archivo ajeno.
export function headerValueErrors(components: TemplateComponent[], headerValue: unknown, storagePrefix: string): string[] {
  const header = components.find((component) => component.type === "HEADER");
  const format = header?.type === "HEADER" ? header.format : undefined;
  if (!format || format === "TEXT") {
    return headerValue === null || headerValue === undefined ? [] : ["Encabezado: esta plantilla no lleva archivo ni ubicación"];
  }
  if (!isObject(headerValue)) {
    return [format === "LOCATION" ? "Encabezado: falta la ubicación" : "Encabezado: falta el archivo"];
  }
  if (format === "LOCATION") {
    const { kind, latitude, longitude, name, address } = headerValue;
    const valid =
      kind === "location" &&
      typeof latitude === "number" && Math.abs(latitude) <= 90 &&
      typeof longitude === "number" && Math.abs(longitude) <= 180 &&
      (name === undefined || isText(name, 100)) &&
      (address === undefined || isText(address, 200));
    return valid ? [] : ["Encabezado: ubicación inválida"];
  }
  const { kind, storageKey, mimeType, fileName } = headerValue;
  if (kind !== "media" || typeof storageKey !== "string" || !storageKey.startsWith(storagePrefix)) {
    return ["Encabezado: sube el archivo de nuevo"];
  }
  if (typeof mimeType !== "string" || headerFormatOfMime(mimeType) !== format || !isText(fileName, 200)) {
    return ["Encabezado: el archivo no corresponde al formato elegido"];
  }
  return [];
}
