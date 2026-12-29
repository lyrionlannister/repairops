import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { BillingMethodRequest } from "../entities/billing-method-request.entity.js";

@singleton()
export class BillingMethodRequestDao extends TenantScopedDao<BillingMethodRequest> {
  constructor(
    @inject(repositoryToken(BillingMethodRequest)) repository: Repository<BillingMethodRequest>,
  ) {
    super(repository);
  }

  /**
   * Reserva la clave para el taller activo con una sola inserción.
   *
   * @returns La fila de la clave, con `created: false` si ya estaba reservada.
   */
  async claim(
    idempotencyKey: string,
    requestHash: string,
  ): Promise<{ created: boolean; request: BillingMethodRequest }> {
    const inserted = await this.repository
      .createQueryBuilder()
      .insert()
      .values({ tenantId: this.currentTenantId(), idempotencyKey, requestHash })
      .orIgnore()
      .returning(["id"])
      .execute();
    const request = await this.findByKey(idempotencyKey);
    if (!request) throw new Error("No se pudo reservar la clave del registro");
    return { created: (inserted.raw as unknown[]).length > 0, request };
  }
}
