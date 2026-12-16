import { singleton } from "tsyringe";
import { settingsService } from "../../../identity/settings/settings.service.js";

export type IncomingChatMessage = {
  tenantId: string;
  from: string;
  body: string;
  statusReplied: boolean;
};

export type ChatAutomationResponse = {
  reply?: string;
  transferToHuman?: boolean;
};

// Contrato HTTP hacia n8n (workflow automation/workflows/whatsapp-inbound.json),
// independiente del transporte. Una respuesta sin reply significa "no contestar":
// es lo que devuelve n8n a los mensajes que absorbio en el buffer. `statusReplied` avisa
// que el API ya contestó el estado de la nota a este mensaje, para no repetirlo.
@singleton()
export class ChatAutomationService {
  async send(message: IncomingChatMessage): Promise<ChatAutomationResponse | null> {
    try {
      const automationUrl = await settingsService.getAutomationUrl();
      const response = await fetch(automationUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message),
      });

      if (!response.ok) {
        console.error("Error en n8n:", response.status, response.statusText);
        return null;
      }

      return (await response.json()) as ChatAutomationResponse;
    } catch (error) {
      console.error("Error al enviar mensaje a n8n:", error);
      return null;
    }
  }
}
