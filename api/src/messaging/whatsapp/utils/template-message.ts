import type {
  TemplateComponent,
  TemplateDefinition,
  TemplateHeaderValue,
} from "../types/whatsapp-template.types.js";
import { namedParams } from "./template-components.js";

export const AUTH_CODE_VARIABLE = "codigo";

export const buttonVariable = (index: number): string => `boton_${index + 1}`;

type MessageParameter = Record<string, unknown>;

export type TemplateMessageComponent = {
  type: "header" | "body" | "button";
  sub_type?: string;
  index?: string;
  parameters: MessageParameter[];
};

const textParameters = (
  text: string | undefined,
  variables: Record<string, string>,
): MessageParameter[] =>
  namedParams(text ?? "").map((name) => ({
    type: "text",
    parameter_name: name,
    text: variables[name] ?? "",
  }));

function headerParameters(
  component: Extract<TemplateComponent, { type: "HEADER" }>,
  variables: Record<string, string>,
  headerValue: TemplateHeaderValue | null,
  headerMediaId: string | null,
): MessageParameter[] {
  if (component.format === "TEXT") return textParameters(component.text, variables);
  if (component.format === "LOCATION") {
    if (headerValue?.kind !== "location")
      throw new Error("La plantilla no tiene la ubicación del encabezado");
    const { latitude, longitude, name, address } = headerValue;
    return [{ type: "location", location: { latitude, longitude, name, address } }];
  }
  if (!headerMediaId) throw new Error("La plantilla no tiene el archivo del encabezado");
  const format = component.format.toLowerCase();
  const media: Record<string, string> = { id: headerMediaId };
  if (format === "document" && headerValue?.kind === "media")
    media["filename"] = headerValue.fileName;
  return [{ type: format, [format]: media }];
}

export function buildTemplateMessageComponents(
  definition: Pick<TemplateDefinition, "category" | "components">,
  variables: Record<string, string>,
  headerValue: TemplateHeaderValue | null,
  headerMediaId: string | null,
): TemplateMessageComponent[] {
  if (definition.category === "AUTHENTICATION") {
    const code = variables[AUTH_CODE_VARIABLE] ?? "";
    return [
      { type: "body", parameters: [{ type: "text", text: code }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
    ];
  }

  const message: TemplateMessageComponent[] = [];
  for (const component of definition.components) {
    if (component.type === "HEADER") {
      const parameters = headerParameters(component, variables, headerValue, headerMediaId);
      if (parameters.length > 0) message.push({ type: "header", parameters });
    } else if (component.type === "BODY") {
      const parameters = textParameters(component.text, variables);
      if (parameters.length > 0) message.push({ type: "body", parameters });
    } else if (component.type === "BUTTONS") {
      component.buttons.forEach((button, index) => {
        const value = variables[buttonVariable(index)] ?? "";
        if (button.type === "URL" && namedParams(button.url).length > 0) {
          message.push({
            type: "button",
            sub_type: "url",
            index: String(index),
            parameters: [{ type: "text", text: value }],
          });
        } else if (button.type === "COPY_CODE") {
          message.push({
            type: "button",
            sub_type: "copy_code",
            index: String(index),
            parameters: [{ type: "coupon_code", coupon_code: value }],
          });
        }
      });
    }
  }
  return message;
}

export function renderTemplateBody(components: TemplateComponent[], variables: Record<string, string>): string {
  const body = components.find((component) => component.type === "BODY");
  const text = body && "text" in body ? (body.text ?? "") : "";
  return text.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, (_match, name: string) => variables[name] ?? "");
}
