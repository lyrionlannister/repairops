import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { WhatsappMessagePackage } from "../entities/whatsapp-message-package.entity.js";

@singleton()
export class WhatsappMessagePackageDao extends TenantScopedDao<WhatsappMessagePackage> {
  constructor(
    @inject(repositoryToken(WhatsappMessagePackage)) repository: Repository<WhatsappMessagePackage>,
  ) {
    super(repository);
  }

  async sumGrantedSince(periodStart: Date): Promise<number> {
    const row = await this.scoped()
      .select("COALESCE(SUM(entity.messagesGranted), 0)", "total")
      .andWhere("entity.createdAt >= :periodStart", { periodStart })
      .getRawOne<{ total: string }>();
    return Number(row?.total ?? 0);
  }
}
