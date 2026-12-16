import type { ChatMessageType } from "../../chats/entities/chat-message.entity.js";
import type { RepairNote } from "../../../commerce/repair-notes/entities/repair-note.entity.js";
import type { WhatsappChannel } from "./whatsapp-channel.types.js";

export interface IncomingWhatsappMessage {
  phoneNumberId: string;
  from: string;
  messageId?: string;
  // Texto, o el pie de foto / nombre del lugar en los demas tipos (puede ir vacio).
  body: string;
  contactName?: string;
  messageType: ChatMessageType;
  media?: { id: string; mimeType?: string; sha256?: string };
  location?: { lat: string; lng: string };
}

export interface ResolvedWhatsappContext {
  channel: WhatsappChannel;
  // Nota del tenant resuelto a la que apunta el ref del mensaje, si lo hay.
  note: RepairNote | null;
}
