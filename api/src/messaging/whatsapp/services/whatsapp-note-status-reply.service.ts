import { singleton } from "tsyringe";
import { WhatsappSendService } from "./whatsapp-send.service.js";
import { ChatsService } from "../../chats/services/chats.service.js";
import { LocalService } from "../../../app_platform/local/services/local.service.js";
import { buildNoteStatusReply } from "../utils/note-status-reply.js";
import type { RepairNote } from "../../../commerce/repair-notes/entities/repair-note.entity.js";
import type { WhatsappChannel } from "../types/whatsapp-channel.types.js";
import type { IncomingWhatsappMessage } from "../types/whatsapp-inbound.types.js";

@singleton()
export class WhatsappNoteStatusReplyService {
  constructor(
    private whatsappSendService: WhatsappSendService,
    private chatsService: ChatsService,
    private localService: LocalService,
  ) {}

  async reply(message: IncomingWhatsappMessage, channel: WhatsappChannel, note: RepairNote): Promise<boolean> {
    const local = await this.localService.getConfig();
    const reply = buildNoteStatusReply(note.controlNumber, local.name, note.status);
    if (!reply) return false;

    const waMessageId = message.messageId
      ? await this.whatsappSendService.sendFreeTextOnce(`status:${message.messageId}`, channel, message.from, reply, new Date())
      : await this.whatsappSendService.sendFreeText(channel, message.from, reply, new Date());
    await this.chatsService.recordMessage({
      contactPhone: message.from,
      direction: "outbound",
      sender: "ai",
      body: reply,
      waMessageId,
      repairNoteId: note.id,
    });
    return true;
  }
}
