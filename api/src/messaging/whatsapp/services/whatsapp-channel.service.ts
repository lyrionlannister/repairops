import { singleton } from "tsyringe";
import { WhatsappAccountDao } from "../daos/whatsapp-account.dao.js";
import { WhatsappAccount } from "../entities/whatsapp-account.entity.js";
import { WhatsappPlatformAccountService } from "./whatsapp-platform-account.service.js";
import type { WhatsappChannel } from "../types/whatsapp-channel.types.js";
import type { WhatsappCredentials } from "../types/whatsapp-credentials.types.js";

// Único lugar que decide con qué credenciales habla un taller con Meta: las
// de su cuenta propia o las de la plataforma.
@singleton()
export class WhatsappChannelService {
  constructor(
    private whatsappAccountDao: WhatsappAccountDao,
    private whatsappPlatformAccountService: WhatsappPlatformAccountService,
  ) {}

  async forCurrentTenant(): Promise<WhatsappChannel> {
    return this.forAccount(await this.whatsappAccountDao.getOrCreateForTenant());
  }

  async forAccount(account: WhatsappAccount): Promise<WhatsappChannel> {
    return { account, credentials: await this.credentialsOf(account) };
  }

  private async credentialsOf(account: WhatsappAccount): Promise<WhatsappCredentials> {
    if (account.ownedByPlatform) return this.whatsappPlatformAccountService.getCredentials();
    if (!account.wabaId || !account.phoneNumberId || !account.accessToken) {
      throw new Error("Cuenta propia de WhatsApp sin credenciales");
    }
    return {
      wabaId: account.wabaId,
      phoneNumberId: account.phoneNumberId,
      accessToken: account.accessToken,
      appId: account.appId,
    };
  }
}
