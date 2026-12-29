import { Repository, type SelectQueryBuilder } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { allowSystemScope } from "../../../core/tenancy/tenant-context.js";
import { BillingCharge } from "../entities/billing-charge.entity.js";
import { PAID_PLAN_KEYS } from "../entities/plan.entity.js";

const PLAN_ITEM_CODE = `^(${PAID_PLAN_KEYS.join("|")})-(month|year)$`;

export interface CurrencyTotal {
  currency: string;
  total: string;
}

export interface ItemTotal {
  itemCode: string;
  total: string;
}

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

  /** Los cobros pendientes del taller activo con un enlace vigente, del más antiguo al último. */
  async findPayable(now: Date): Promise<BillingCharge[]> {
    return this.scoped()
      .andWhere("entity.status = 'pending' AND entity.checkoutUrl IS NOT NULL")
      .andWhere("(entity.checkoutExpiresAt IS NULL OR entity.checkoutExpiresAt > :now)", { now })
      .orderBy("entity.occurredAt")
      .getMany();
  }

  /** El cobro más reciente del taller activo que no es de suscripción. */
  async findLatestPurchase(): Promise<BillingCharge | null> {
    return this.scoped()
      .andWhere("entity.chargeType NOT IN ('subscription', 'proration')")
      .orderBy("entity.occurredAt", "DESC")
      .addOrderBy("entity.id", "DESC")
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

  /** Lo aprobado en `[start, end)` por todos los talleres, sumado por moneda. */
  async sumApprovedByCurrencyAcrossTenants(start: Date, end: Date): Promise<CurrencyTotal[]> {
    return allowSystemScope(() =>
      this.repository
        .createQueryBuilder("entity")
        .select("entity.currency", "currency")
        .addSelect("SUM(entity.amount)", "total")
        .where("entity.status = 'approved'")
        .andWhere("entity.occurredAt >= :start AND entity.occurredAt < :end", { start, end })
        .groupBy("entity.currency")
        .orderBy("entity.currency")
        .getRawMany<CurrencyTotal>(),
    );
  }

  /** Lo aprobado por planes desde `since` en una moneda, sumado por artículo. */
  async sumApprovedPlanChargesAcrossTenants(since: Date, currency: string): Promise<ItemTotal[]> {
    return allowSystemScope(() =>
      this.approvedPlanCharges()
        .andWhere("entity.occurredAt >= :since AND entity.currency = :currency", { since, currency })
        .select("entity.itemCode", "itemCode")
        .addSelect("SUM(entity.amount)", "total")
        .groupBy("entity.itemCode")
        .orderBy("entity.itemCode")
        .getRawMany<ItemTotal>(),
    );
  }

  /** Los últimos cobros de plan aprobados de todos los talleres, con su taller. */
  async findRecentApprovedPlanChargesAcrossTenants(limit: number): Promise<BillingCharge[]> {
    return allowSystemScope(() =>
      this.approvedPlanCharges()
        .innerJoinAndSelect("entity.tenant", "tenant")
        .orderBy("entity.occurredAt", "DESC")
        .limit(limit)
        .getMany(),
    );
  }

  /** Cobros aprobados de un plan, sin filtro de taller: solo para la plataforma. */
  private approvedPlanCharges(): SelectQueryBuilder<BillingCharge> {
    return this.repository
      .createQueryBuilder("entity")
      .where("entity.status = 'approved'")
      .andWhere("entity.chargeType IN ('subscription', 'proration')")
      .andWhere("entity.itemCode ~ :planItemCode", { planItemCode: PLAN_ITEM_CODE });
  }
}
