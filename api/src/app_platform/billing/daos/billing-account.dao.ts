import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { allowSystemScope } from "../../../core/tenancy/tenant-context.js";
import { BillingAccount } from "../entities/billing-account.entity.js";

@singleton()
export class BillingAccountDao extends TenantScopedDao<BillingAccount> {
  constructor(@inject(repositoryToken(BillingAccount)) repository: Repository<BillingAccount>) {
    super(repository);
  }

  /** Resuelve el taller de un resultado de pagos, que solo trae el cliente. */
  async findByCustomerIdAcrossTenants(customerId: string): Promise<BillingAccount | null> {
    return allowSystemScope(() => this.repository.findOneBy({ customerId }));
  }
}
