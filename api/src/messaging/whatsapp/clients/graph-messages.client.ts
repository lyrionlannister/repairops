import { graphFetch } from "./graph-http.js";
import type { TemplateMessageComponent } from "../utils/template-message.js";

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
  template: { metaName: string; language: string },
  components: TemplateMessageComponent[],
): Promise<{ messages: Array<{ id: string }> }> {
  return graphFetch(`/${phoneNumberId}/messages`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: template.metaName,
        language: { code: template.language },
        ...(components.length > 0 ? { components } : {}),
      },
    }),
  });
}
