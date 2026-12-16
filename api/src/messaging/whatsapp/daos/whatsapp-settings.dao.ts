import { Repository } from "typeorm";
import { inject, singleton } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { WhatsappSettings } from "../entities/whatsapp-settings.entity.js";

@singleton()
export class WhatsappSettingsDao extends TenantScopedDao<WhatsappSettings> {
  constructor(@inject(repositoryToken(WhatsappSettings)) repository: Repository<WhatsappSettings>) {
    super(repository);
  }

  async getOrCreate(): Promise<WhatsappSettings> {
    const tenantId = this.currentTenantId();
    await this.repository
      .createQueryBuilder()
      .insert()
      .values({ tenantId, aiRepliesEnabled: true, automationUrl: null, n8nEditorUrl: null })
      .orIgnore()
      .execute();
    return this.scoped("settings").getOneOrFail();
  }
}
