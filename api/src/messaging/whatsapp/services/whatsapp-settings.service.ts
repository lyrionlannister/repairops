import { singleton } from "tsyringe";
import { WhatsappSettingsDao } from "../daos/whatsapp-settings.dao.js";
import { ExcludedPhoneDao } from "../daos/excluded-phone.dao.js";

@singleton()
export class WhatsappSettingsService {
  constructor(
    private whatsappSettingsDao: WhatsappSettingsDao,
    private excludedPhoneDao: ExcludedPhoneDao,
  ) {}

  async isPhoneExcluded(phone: string): Promise<boolean> {
    return this.excludedPhoneDao.isExcluded(phone);
  }

  async aiRepliesEnabled(): Promise<boolean> {
    return (await this.whatsappSettingsDao.getOrCreate()).aiRepliesEnabled;
  }
}
