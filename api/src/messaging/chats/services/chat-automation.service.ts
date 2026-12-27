import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { settingsService } from "../../../identity/settings/settings.service.js";
import { checkAutomationUrl } from "../../../core/common/utils/automation-url.js";

// n8n retiene el mensaje ~3 s en su buffer antes de responder; 15 s deja
// margen sin acumular jobs colgados si el destino no responde (OWASP B1).
const AUTOMATION_TIMEOUT_MS = 15_000;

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
      // Revalidar al enviar, no solo al guardar: cubre URLs guardadas antes
      // de esta regla y el fallback de entorno. Sin lista en producción la
      // automatización queda deshabilitada (fail-closed, OWASP B1).
      const check = checkAutomationUrl(automationUrl);
      if (!check.ok) {
        logger.error("Automatización deshabilitada, no se envía a n8n", check.error);
        return null;
      }
      const response = await fetch(automationUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(AUTOMATION_TIMEOUT_MS),
      });

      if (!response.ok) {
        logger.error("Error en n8n", response.status, response.statusText);
        return null;
      }

      return (await response.json()) as ChatAutomationResponse;
    } catch (error) {
      logger.error("Error al enviar mensaje a n8n", error);
      return null;
    }
  }
}
