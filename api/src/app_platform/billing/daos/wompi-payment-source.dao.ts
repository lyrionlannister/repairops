import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { WompiPaymentSource } from "../entities/wompi-payment-source.entity.js";

export type NewWompiPaymentSource = Pick<
  WompiPaymentSource,
  "wompiSourceId" | "type" | "brand" | "lastFour" | "expMonth" | "expYear" | "customerEmail" | "autoCharge"
>;

@singleton()
export class WompiPaymentSourceDao extends TenantScopedDao<WompiPaymentSource> {
  constructor(
    @inject(repositoryToken(WompiPaymentSource)) repository: Repository<WompiPaymentSource>,
  ) {
    super(repository);
  }

  async findActive(): Promise<WompiPaymentSource | null> {
    return this.scoped("source").andWhere("source.status = 'active'").getOne();
  }

  // Una sola fuente activa por taller (índice único parcial): la anterior
  // pasa a `replaced` en la misma transacción, nunca quedan dos activas.
  async replaceActive(data: NewWompiPaymentSource): Promise<WompiPaymentSource> {
    return runInTransaction(async () => {
      await this.repository
        .createQueryBuilder()
        .update()
        .set({ status: "replaced" })
        .where("tenant_id = :tenantId AND status = 'active'", { tenantId: getCurrentTenantId() })
        .execute();
      return this.create({ ...data, status: "active" });
    });
  }
}
