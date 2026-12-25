import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import {
  WompiPaymentSource,
  type WompiPaymentSourceFailure,
} from "../entities/wompi-payment-source.entity.js";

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
      await this.retireActive();
      return this.create({ ...data, status: "active" });
    });
  }

  // La tarjeta anterior sigue activa hasta que esta pase el 3DS. Un intento
  // nuevo invalida el que hubiera quedado a medias.
  async createPending(data: NewWompiPaymentSource): Promise<WompiPaymentSource> {
    return runInTransaction(async () => {
      await this.repository
        .createQueryBuilder()
        .update()
        .set({ status: "failed", failureReason: "superseded" })
        .where("tenant_id = :tenantId AND status = 'pending'", { tenantId: getCurrentTenantId() })
        .execute();
      return this.create({ ...data, status: "pending" });
    });
  }

  // null = ya no estaba pendiente (otra consulta la resolvió antes).
  async activate(id: string): Promise<WompiPaymentSource | null> {
    return runInTransaction(async () => {
      const pending = await this.scoped("source")
        .andWhere("source.id = :id", { id })
        .andWhere("source.status = 'pending'")
        .setLock("pessimistic_write")
        .getOne();
      if (!pending) return null;
      await this.retireActive();
      return this.update(id, { status: "active" });
    });
  }

  async fail(id: string, failureReason: WompiPaymentSourceFailure): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update()
      .set({ status: "failed", failureReason })
      .where("id = :id AND tenant_id = :tenantId AND status = 'pending'", {
        id,
        tenantId: getCurrentTenantId(),
      })
      .execute();
  }

  // Contra now() de Postgres, igual que WompiChargeDao.findStaleOpenAcrossTenants.
  async isOlderThan(id: string, minutes: number): Promise<boolean> {
    return this.scoped("source")
      .andWhere("source.id = :id", { id })
      .andWhere("source.createdAt <= now() - make_interval(mins => :minutes)", { minutes })
      .getExists();
  }

  // Excepción deliberada al filtro de tenant, solo para la conciliación y
  // siempre dentro de allowSystemScope(): desafíos 3DS abandonados.
  async findStalePendingAcrossTenants(olderThanMinutes: number): Promise<WompiPaymentSource[]> {
    return this.repository
      .createQueryBuilder("source")
      .where("source.status = 'pending'")
      .andWhere("source.createdAt <= now() - make_interval(mins => :minutes)", {
        minutes: olderThanMinutes,
      })
      .orderBy("source.id", "ASC")
      .getMany();
  }

  private async retireActive(): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update()
      .set({ status: "replaced" })
      .where("tenant_id = :tenantId AND status = 'active'", { tenantId: getCurrentTenantId() })
      .execute();
  }
}
