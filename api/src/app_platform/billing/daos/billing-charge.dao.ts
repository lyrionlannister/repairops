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

  /**
   * El cobro del taller activo, insertado con `initial` si no existía y bloqueado hasta que
   * termine la transacción en curso, que debe existir.
   *
   * @throws {Error} Si el cobro ya pertenece a otro taller.
   */
  async lockOrCreate(
    initial: Partial<BillingCharge> & { chargeId: string },
  ): Promise<BillingCharge> {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values({ ...initial, tenantId: this.currentTenantId() })
      .orIgnore()
      .execute();
    const charge = await this.scoped()
      .andWhere("entity.chargeId = :chargeId", { chargeId: initial.chargeId })
      .setLock("pessimistic_write")
      .getOne();
    if (!charge) throw new Error("El cobro pertenece a otro taller");
    return charge;
  }

  /** Para resultados de facturación, que solo identifican el cobro. */
  async findByChargeIdAcrossTenants(chargeId: string): Promise<BillingCharge | null> {
    return allowSystemScope(() => this.repository.findOneBy({ chargeId }));
  }
}
