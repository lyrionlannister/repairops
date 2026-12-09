import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { WompiPrice } from "../entities/wompi-price.entity.js";
import type { BillingPriceKey } from "../entities/billing-price-key.js";

// Catálogo de la plataforma, sin tenant_id -- igual criterio que StripePriceDao.
@singleton()
export class WompiPriceDao extends BaseDao<WompiPrice> {
  constructor(@inject(repositoryToken(WompiPrice)) repository: Repository<WompiPrice>) {
    super(repository);
  }

  async findByKey(key: BillingPriceKey): Promise<WompiPrice | null> {
    return this.repository.findOneBy({ key });
  }
}
