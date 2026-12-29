import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { allowSystemScope } from "../../../core/tenancy/tenant-context.js";
import { BillingCharge } from "../entities/billing-charge.entity.js";

@singleton()
export class BillingChargeDao extends TenantScopedDao<BillingCharge> {
  constructor(@inject(repositoryToken(BillingCharge)) repository: Repository<BillingCharge>) {
    super(repository);
  }

  /** Para resultados de facturación, que solo identifican el cobro. */
  async findByChargeIdAcrossTenants(chargeId: string): Promise<BillingCharge | null> {
    return allowSystemScope(() => this.repository.findOneBy({ chargeId }));
  }
}
