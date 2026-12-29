import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { allowSystemScope } from "../../../core/tenancy/tenant-context.js";
import { TenantFiscalProfile } from "../entities/tenant-fiscal-profile.entity.js";

export type FiscalProfileData = Pick<
  TenantFiscalProfile,
  | "country"
  | "personType"
  | "identificationType"
  | "identification"
  | "legalName"
  | "municipalityCode"
  | "taxRegime"
  | "postalCode"
  | "email"
>;

@singleton()
export class TenantFiscalProfileDao extends TenantScopedDao<TenantFiscalProfile> {
  constructor(
    @inject(repositoryToken(TenantFiscalProfile)) repository: Repository<TenantFiscalProfile>,
  ) {
    super(repository);
  }

  /**
   * Crea o reemplaza el perfil del taller activo en una sola sentencia: dos guardados
   * simultáneos se serializan sobre la fila en vez de chocar.
   */
  async upsert(data: FiscalProfileData): Promise<TenantFiscalProfile> {
    const tenantId = this.currentTenantId();
    await this.repository.upsert({ ...data, tenantId }, ["tenantId"]);
    return this.repository.findOneByOrFail({ tenantId });
  }

  /** Para consumidores de mensajes, que no tienen taller en contexto. */
  async findByTenantIdAcrossTenants(tenantId: string): Promise<TenantFiscalProfile | null> {
    return allowSystemScope(() => this.repository.findOneBy({ tenantId }));
  }
}
