import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { WompiCharge, type WompiChargeStatus } from "../entities/wompi-charge.entity.js";

export type FinalWompiChargeStatus = Exclude<WompiChargeStatus, "pending">;

@singleton()
export class WompiChargeDao extends TenantScopedDao<WompiCharge> {
  constructor(@inject(repositoryToken(WompiCharge)) repository: Repository<WompiCharge>) {
    super(repository);
  }

  async findForPeriod(subscriptionId: string, periodStart: Date): Promise<WompiCharge[]> {
    return this.scoped("charge")
      .andWhere("charge.subscriptionId = :subscriptionId", { subscriptionId })
      .andWhere("charge.periodStart = :periodStart", { periodStart })
      .orderBy("charge.id", "ASC")
      .getMany();
  }

  // Antigüedad contra now() de Postgres, no contra el reloj de Node:
  // fecha_creacion la pone la base y un desfase de zona horaria entre
  // ambos adelantaría o atrasaría la reconciliación horas.
  async findStaleAutoPending(
    subscriptionId: string,
    periodStart: Date,
    olderThanMinutes: number,
  ): Promise<WompiCharge[]> {
    return this.scoped("charge")
      .andWhere("charge.subscriptionId = :subscriptionId", { subscriptionId })
      .andWhere("charge.periodStart = :periodStart", { periodStart })
      .andWhere("charge.status = 'pending'")
      .andWhere("charge.channel = 'auto'")
      .andWhere("charge.createdAt <= now() - make_interval(mins => :minutes)", {
        minutes: olderThanMinutes,
      })
      .orderBy("charge.id", "ASC")
      .getMany();
  }

  async findPendingCheckout(subscriptionId: string): Promise<WompiCharge | null> {
    return this.scoped("charge")
      .andWhere("charge.subscriptionId = :subscriptionId", { subscriptionId })
      .andWhere("charge.status = 'pending'")
      .andWhere("charge.channel = 'checkout'")
      .orderBy("charge.id", "DESC")
      .getOne();
  }

  // Excepción deliberada al filtro de tenant, siempre dentro de
  // allowSystemScope(): el webhook de Wompi no trae JWT y resuelve el tenant
  // a partir de la referencia del cobro.
  async findByReferenceAcrossTenants(reference: string): Promise<WompiCharge | null> {
    return this.repository.findOneBy({ reference });
  }

  async attachTransaction(id: string, wompiTransactionId: string): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update()
      .set({ wompiTransactionId })
      .where("id = :id AND tenant_id = :tenantId", { id, tenantId: getCurrentTenantId() })
      .execute();
  }

  // Único paso pending -> final, atómico: el webhook, la respuesta síncrona
  // de Wompi y la reconciliación del ciclo pueden llegar a la vez, y solo el
  // primero gana. null = ya estaba resuelto (o no es de este tenant).
  async settlePending(
    id: string,
    status: FinalWompiChargeStatus,
    details: { wompiTransactionId: string | null; statusMessage: string | null },
  ): Promise<WompiCharge | null> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({
        status,
        statusMessage: details.statusMessage,
        settledAt: () => "now()",
        ...(details.wompiTransactionId ? { wompiTransactionId: details.wompiTransactionId } : {}),
      })
      .where("id = :id AND tenant_id = :tenantId AND status = 'pending'", {
        id,
        tenantId: getCurrentTenantId(),
      })
      .returning("*")
      .execute();
    if ((result.raw as unknown[]).length === 0) return null;
    return this.findById(id);
  }
}
