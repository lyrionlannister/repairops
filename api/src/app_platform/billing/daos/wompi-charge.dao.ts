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

  // A lo más uno por suscripción (UQ_wompi_charges_open).
  async findOpen(subscriptionId: string): Promise<WompiCharge | null> {
    return this.scoped("charge")
      .andWhere("charge.subscriptionId = :subscriptionId", { subscriptionId })
      .andWhere("charge.status = 'pending'")
      .getOne();
  }

  // Excepción deliberada al filtro de tenant, solo para la conciliación y
  // siempre dentro de allowSystemScope(). Antigüedad contra now() de Postgres,
  // no contra el reloj de Node: fecha_creacion la pone la base y un desfase de
  // zona horaria entre ambos adelantaría o atrasaría la conciliación horas.
  async findStaleOpenAcrossTenants(olderThanMinutes: number): Promise<WompiCharge[]> {
    return this.repository
      .createQueryBuilder("charge")
      .where("charge.status = 'pending'")
      .andWhere("charge.createdAt <= now() - make_interval(mins => :minutes)", {
        minutes: olderThanMinutes,
      })
      .orderBy("charge.id", "ASC")
      .getMany();
  }

  // Otro cobro ya pagó el periodo de este (doble pago del dueño).
  async periodAlreadyPaid(charge: WompiCharge): Promise<boolean> {
    return this.scoped("charge")
      .andWhere("charge.subscriptionId = :subscriptionId", {
        subscriptionId: charge.subscriptionId,
      })
      .andWhere("charge.id <> :id", { id: charge.id })
      .andWhere("charge.status = 'approved'")
      .andWhere("charge.periodEnd > :periodStart", { periodStart: charge.periodStart })
      .getExists();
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

  // Atómico: el webhook, la respuesta síncrona y la conciliación pueden llegar
  // a la vez, y solo el primero gana (null = nada que cambiar). Una aprobación
  // sí reemplaza a un fallo previo: Web Checkout deja reintentar con la misma
  // referencia y Wompi ya cobró. Nada reemplaza a una aprobación.
  async settle(
    id: string,
    status: FinalWompiChargeStatus,
    details: { wompiTransactionId: string | null; statusMessage: string | null },
  ): Promise<WompiCharge | null> {
    const from =
      status === "approved" ? ["pending", "declined", "error", "expired"] : ["pending"];
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({
        status,
        statusMessage: details.statusMessage,
        settledAt: () => "now()",
        ...(details.wompiTransactionId ? { wompiTransactionId: details.wompiTransactionId } : {}),
      })
      .where("id = :id AND tenant_id = :tenantId AND status IN (:...from)", {
        id,
        tenantId: getCurrentTenantId(),
        from,
      })
      .returning("id")
      .execute();
    if ((result.raw as unknown[]).length === 0) return null;
    return this.findById(id);
  }
}
