import { graphFetch } from "./graph-http.js";
import type { TemplateDefinition } from "./graph-templates.client.js";

export async function sendTextMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  body: string,
): Promise<{ messages: Array<{ id: string }> }> {
  return graphFetch(`/${phoneNumberId}/messages`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body },
    }),
  });
}

export async function sendTemplateMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  entry: TemplateDefinition,
  variables: Record<string, string>,
): Promise<{ messages: Array<{ id: string }> }> {
  return graphFetch(`/${phoneNumberId}/messages`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: entry.metaName,
        language: { code: entry.language },
        components: [
          {
            type: "body",
            parameters: entry.variables.map((name) => ({
              type: "text",
              parameter_name: name,
              text: variables[name] ?? "",
            })),
          },
        ],
      },
    }),
  });
}
