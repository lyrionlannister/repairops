import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { ChatsService } from "../../chats/services/chats.service.js";
import { ChatMediaService } from "../../chats/services/chat-media.service.js";
import { normalizePhone } from "../../chats/helpers/chats.helpers.js";
import type { ResolvedWhatsappContext, IncomingWhatsappMessage } from "../types/whatsapp-inbound.types.js";

@singleton()
export class InboundMessageRecorder {
  constructor(
    private chatsService: ChatsService,
    private chatMediaService: ChatMediaService,
  ) {}

  // Una falla al bajar el archivo de Meta deja el mensaje con su tipo y sin archivo: nunca tumba el webhook.
  async record(message: IncomingWhatsappMessage, { channel, note }: ResolvedWhatsappContext): Promise<void> {
    const stored =
      message.media && message.messageId
        ? await this.chatMediaService.ingest({
            mediaId: message.media.id,
            waMessageId: message.messageId,
            contactPhone: normalizePhone(message.from),
            phoneNumberId: channel.credentials.phoneNumberId,
            accessToken: channel.credentials.accessToken,
          })
        : null;

    await this.chatsService.recordMessage({
      contactPhone: message.from,
      direction: "inbound",
      sender: "customer",
      body: message.body,
      waMessageId: message.messageId,
      repairNoteId: note?.id ?? null,
      messageType: message.messageType,
      mediaKey: stored?.mediaKey ?? null,
      mediaMime: stored?.mediaMime ?? null,
      mediaSize: stored?.mediaSize ?? null,
      locationLat: message.location?.lat ?? null,
      locationLng: message.location?.lng ?? null,
    });

    if (message.contactName) {
      this.chatsService
        .saveContactName(message.from, message.contactName)
        .catch((err) => logger.warn("Error guardando nombre de contacto", err));
    }
  }
}
