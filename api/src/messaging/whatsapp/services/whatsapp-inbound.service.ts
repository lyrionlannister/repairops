import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { WhatsappTenantResolver } from "./whatsapp-tenant-resolver.service.js";
import { WhatsappSettingsService } from "./whatsapp-settings.service.js";
import { InboundMessageRecorder } from "./inbound-message-recorder.service.js";
import { WhatsappAutomationQueueService } from "./whatsapp-automation-queue.service.js";
import { WhatsappNoteStatusReplyService } from "./whatsapp-note-status-reply.service.js";
import { humanModeService } from "../../../app_platform/human-mode/human-mode.service.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import type { ResolvedWhatsappContext, IncomingWhatsappMessage } from "../types/whatsapp-inbound.types.js";

// WhatsApp solo atiende: el cliente escribe primero (escaneando el QR de su nota) y se le
// responde dentro de la ventana de 24h que abre su propio mensaje.
@singleton()
export class WhatsappInboundService {
  constructor(
    private tenantResolver: WhatsappTenantResolver,
    private whatsappSettingsService: WhatsappSettingsService,
    private inboundMessageRecorder: InboundMessageRecorder,
    private whatsappAutomationQueueService: WhatsappAutomationQueueService,
    private whatsappNoteStatusReplyService: WhatsappNoteStatusReplyService,
  ) {}

  async handle(message: IncomingWhatsappMessage): Promise<void> {
    const context = await this.tenantResolver.resolve(message.phoneNumberId, message.from, message.body);
    if (!context) return;

    await runWithTenant(context.channel.account.tenantId, () => this.handleForTenant(message, context));
  }

  private async handleForTenant(message: IncomingWhatsappMessage, context: ResolvedWhatsappContext): Promise<void> {
    const { channel, note } = context;
    if (await this.whatsappSettingsService.isPhoneExcluded(message.from)) {
      logger.info("Mensaje ignorado por exclusión de teléfono");
      return;
    }

    // Se guarda antes de decidir si se responde: el inbox ve todo lo que escribe el cliente
    // y la ventana de 24h se calcula sobre este mensaje.
    await this.inboundMessageRecorder.record(message, context);

    if (!(await this.whatsappSettingsService.aiRepliesEnabled())) {
      logger.info("Mensaje sin respuesta automática: deshabilitadas en el tenant");
      return;
    }
    if (await humanModeService.isActive(message.from)) {
      logger.info("Conversación en modo humano, sin respuesta automática");
      return;
    }

    // Un ref inexistente no recibe nada que confirme o niegue que existe.
    const statusReplied = note ? await this.whatsappNoteStatusReplyService.reply(message, channel, note) : false;

    // Cola aparte: n8n retiene cada llamada mientras el contacto sigue escribiendo, y
    // esperarla aqui serializaria los mensajes y anularia su buffer.
    if (message.body.trim()) {
      await this.whatsappAutomationQueueService.enqueue({
        tenantId: channel.account.tenantId,
        accountId: channel.account.id,
        from: message.from,
        body: message.body,
        repairNoteId: note?.id ?? null,
        sourceMessageId: message.messageId,
        statusReplied,
      });
    }
  }
}
