import { inject, singleton } from "tsyringe";
import type { Repository } from "typeorm";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { WhatsappPlatformAccount } from "../entities/whatsapp-platform-account.entity.js";

// Configuración de la plataforma, sin tenant_id -- igual criterio que
// WhatsappMetaPricingDao.
@singleton()
export class WhatsappPlatformAccountDao extends BaseDao<WhatsappPlatformAccount> {
  constructor(
    @inject(repositoryToken(WhatsappPlatformAccount)) repository: Repository<WhatsappPlatformAccount>,
  ) {
    super(repository);
  }

  async find(): Promise<WhatsappPlatformAccount | null> {
    return this.repository.findOneBy({ singleton: true });
  }

  async save(data: Partial<WhatsappPlatformAccount>): Promise<WhatsappPlatformAccount> {
    const existing = await this.find();
    return this.repository.save(this.repository.create({ ...existing, ...data, singleton: true }));
  }
}
