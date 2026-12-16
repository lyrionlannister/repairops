import { Repository } from "typeorm";
import { inject, singleton } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { ExcludedPhone } from "../entities/excluded-phone.entity.js";

@singleton()
export class ExcludedPhoneDao extends TenantScopedDao<ExcludedPhone> {
  constructor(@inject(repositoryToken(ExcludedPhone)) repository: Repository<ExcludedPhone>) {
    super(repository);
  }

  async isExcluded(phone: string): Promise<boolean> {
    return this.scoped("excluded").andWhere("excluded.phone = :phone", { phone }).getExists();
  }
}
