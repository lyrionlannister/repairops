import { Repository } from "typeorm";
import { inject, singleton } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { WhatsappTemplateUsage } from "../entities/whatsapp-template-usage.entity.js";

@singleton()
export class WhatsappTemplateUsageDao extends TenantScopedDao<WhatsappTemplateUsage> {
  constructor(@inject(repositoryToken(WhatsappTemplateUsage)) repository: Repository<WhatsappTemplateUsage>) {
    super(repository);
  }

  async findByTrigger(triggerEvent: string): Promise<WhatsappTemplateUsage | null> {
    return this.scoped("usage").andWhere("usage.triggerEvent = :triggerEvent", { triggerEvent }).getOne();
  }

  async upsertForTrigger(triggerEvent: string, catalogEntryId: string, enabled: boolean): Promise<WhatsappTemplateUsage> {
    const tenantId = this.currentTenantId();
    await this.repository.upsert({ tenantId, triggerEvent, catalogEntryId, enabled }, ["tenantId", "triggerEvent"]);
    return this.repository.findOneByOrFail({ tenantId, triggerEvent });
  }

  async findAllForTenant(): Promise<WhatsappTemplateUsage[]> {
    return this.scoped("usage").orderBy("usage.triggerEvent", "ASC").getMany();
  }

  async deleteByTrigger(triggerEvent: string): Promise<boolean> {
    const result = await this.repository.delete({ tenantId: this.currentTenantId(), triggerEvent });
    return (result.affected ?? 0) > 0;
  }
}
