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

  /**
   * La cuenta del taller activo, creada si falta y bloqueada hasta que termine la transacción
   * en curso, que debe existir.
   */
  async lockOrCreate(): Promise<BillingAccount> {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values({ tenantId: this.currentTenantId() })
      .orIgnore()
      .execute();
    const account = await this.scoped().setLock("pessimistic_write").getOne();
    if (!account) throw new Error("No se pudo bloquear la cuenta de cobro");
    return account;
  }

  /** Resuelve el taller de un resultado de pagos, que solo trae el cliente. */
  async findByCustomerIdAcrossTenants(customerId: string): Promise<BillingAccount | null> {
    return allowSystemScope(() => this.repository.findOneBy({ customerId }));
  }
}
