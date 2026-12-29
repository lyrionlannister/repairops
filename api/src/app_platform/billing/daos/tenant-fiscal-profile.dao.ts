import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { allowSystemScope } from "../../../core/tenancy/tenant-context.js";
import { TenantFiscalProfile } from "../entities/tenant-fiscal-profile.entity.js";

@singleton()
export class TenantFiscalProfileDao extends TenantScopedDao<TenantFiscalProfile> {
  constructor(
    @inject(repositoryToken(TenantFiscalProfile)) repository: Repository<TenantFiscalProfile>,
  ) {
    super(repository);
  }

  /** Para consumidores de mensajes, que no tienen taller en contexto. */
  async findByTenantIdAcrossTenants(tenantId: string): Promise<TenantFiscalProfile | null> {
    return allowSystemScope(() => this.repository.findOneBy({ tenantId }));
  }
}
