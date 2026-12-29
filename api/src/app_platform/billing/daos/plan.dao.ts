import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { Plan, type PlanKey } from "../entities/plan.entity.js";

// BaseDao y no TenantScopedDao: el catálogo de planes es de la plataforma, sin tenant_id.
@singleton()
export class PlanDao extends BaseDao<Plan> {
  constructor(@inject(repositoryToken(Plan)) repository: Repository<Plan>) {
    super(repository);
  }

  async findByKey(key: PlanKey): Promise<Plan | null> {
    return this.repository.findOneBy({ key });
  }

  /** Bloquea la fila del plan hasta que termine la transacción en curso. */
  async lockByKey(key: PlanKey): Promise<void> {
    await this.repository.findOne({ where: { key }, lock: { mode: "pessimistic_write" } });
  }

  async updateLimits(
    key: Exclude<PlanKey, "platform">,
    limits: Pick<Plan, "maxUsers" | "maxBranches" | "maxRoles" | "whatsappMonthlyQuota">,
  ): Promise<void> {
    await this.repository.update({ key }, limits);
  }

  override async findAll(): Promise<Plan[]> {
    return this.repository.find({ order: { id: "ASC" } });
  }
}
