import type { WhatsappAccount } from "../entities/whatsapp-account.entity.js";
import type { WhatsappCredentials } from "./whatsapp-credentials.types.js";

export interface WhatsappChannel {
  account: WhatsappAccount;
  credentials: WhatsappCredentials;
}
