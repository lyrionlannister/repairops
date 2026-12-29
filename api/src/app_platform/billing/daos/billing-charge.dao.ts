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
   * @returns `null` si el cobro ya pertenece a otro taller.
   */
  async lockOrCreate(
    initial: Partial<BillingCharge> & { chargeId: string },
  ): Promise<BillingCharge | null> {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values({ ...initial, tenantId: this.currentTenantId() })
      .orIgnore()
      .execute();
    return this.scoped()
      .andWhere("entity.chargeId = :chargeId", { chargeId: initial.chargeId })
      .setLock("pessimistic_write")
      .getOne();
  }

  /** El cobro del taller activo, bloqueado hasta que termine la transacción en curso. */
  async lock(chargeId: string): Promise<BillingCharge | null> {
    return this.scoped()
      .andWhere("entity.chargeId = :chargeId", { chargeId })
      .setLock("pessimistic_write")
      .getOne();
  }

  /**
   * Los cobros del taller activo con la factura rechazada, en orden de creación y bloqueados
   * hasta que termine la transacción en curso.
   */
  async lockRejectedInvoices(): Promise<BillingCharge[]> {
    return this.scoped()
      .andWhere("entity.invoiceStatus = 'rejected'")
      .orderBy("entity.id")
      .setLock("pessimistic_write")
      .getMany();
  }

  /** Para resultados de facturación, que solo identifican el cobro. */
  async findByChargeIdAcrossTenants(chargeId: string): Promise<BillingCharge | null> {
    return allowSystemScope(() => this.repository.findOneBy({ chargeId }));
  }
}
