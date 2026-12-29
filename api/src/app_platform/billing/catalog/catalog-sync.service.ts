import { delay, inject, singleton } from "tsyringe";
import { billingEnv } from "../../../core/config/env.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { logger } from "../../../core/logging/logger.js";
import { CatalogApplicationDao } from "../daos/catalog-application.dao.js";
import { CatalogDao } from "../daos/catalog.dao.js";
import { PlanDao } from "../daos/plan.dao.js";
import { BillingUnavailableError } from "../errors/billing-unavailable.error.js";
import { BillingMessaging } from "../messaging/billing-messaging.js";
import type { InboundMessage } from "../messaging/messaging.types.js";
import { pause } from "../messaging/pause.js";
import { CatalogSnapshotClient } from "./catalog-snapshot.client.js";
import {
  InvalidCatalogElementError,
  parseApplication,
  parseItem,
  type CatalogItemData,
} from "./catalog.parsers.js";

const QUEUE = "catalog.events.repairops";
const PLAN_ITEM_CODE = /^(basico|crecimiento|cadena)-(month|year)$/;

export type CatalogKind = "application" | "item";

const KIND_BY_EVENT: Record<string, CatalogKind> = {
  "application.updated": "application",
  "item.updated": "item",
};

/**
 * Mantiene la copia local de la aplicación `repairops` y de sus artículos, a partir de la
 * foto completa y de los eventos del catálogo.
 */
@singleton()
export class CatalogSyncService {
  private stopper: AbortController | null = null;

  constructor(
    @inject(CatalogDao) private readonly catalog: CatalogDao,
    @inject(CatalogApplicationDao) private readonly applications: CatalogApplicationDao,
    @inject(PlanDao) private readonly plans: PlanDao,
    @inject(CatalogSnapshotClient) private readonly snapshots: CatalogSnapshotClient,
    @inject(delay(() => BillingMessaging)) private readonly messaging: BillingMessaging,
  ) {}

  /**
   * Consume los eventos del catálogo y pide la foto al arrancar y cada
   * `CATALOG_SNAPSHOT_MINUTES`. Vuelve enseguida; repetir la llamada no hace nada.
   *
   * @throws {Error} Si falta la configuración de cobro.
   */
  start(): void {
    if (this.stopper) return;
    const { catalogSnapshotMinutes } = billingEnv();
    this.stopper = new AbortController();
    this.messaging.catalog.consume(QUEUE, (message) => this.receive(message));
    void this.snapshotLoop(catalogSnapshotMinutes * 60_000, this.stopper.signal);
  }

  /** Detiene las fotos periódicas. El consumidor se cierra con la conexión. */
  stop(): void {
    this.stopper?.abort();
    this.stopper = null;
  }

  /**
   * Guarda el elemento solo si su `version` supera la guardada. Un plan actualiza además
   * los límites de su fila en `plans`, en la misma transacción.
   *
   * @returns `false` si la copia ya tenía esa versión o una mayor.
   * @throws {InvalidCatalogElementError} Si el elemento no cumple el contrato.
   */
  async apply(kind: CatalogKind, payload: unknown): Promise<boolean> {
    if (kind === "application") {
      const application = parseApplication(payload);
      return this.applications.saveIfNewer(application);
    }
    const item = parseItem(payload);
    return runInTransaction(async () => {
      const saved = await this.catalog.saveItemIfNewer(item);
      if (saved) await this.updatePlan(item);
      return saved;
    });
  }

  /**
   * Pide la foto y aplica cada elemento por separado. Uno inválido se salta y se registra.
   *
   * @throws {Error} Si la foto no se puede pedir o un elemento no se puede guardar.
   */
  async syncSnapshot(): Promise<void> {
    const snapshot = await this.snapshots.fetch();
    for (const application of snapshot.applications)
      await this.applyOrSkip("application", application);
    for (const item of snapshot.items) await this.applyOrSkip("item", item);
  }

  /** @throws {BillingUnavailableError} Si la copia aún no tiene la aplicación. */
  async requireReady(): Promise<void> {
    if (!(await this.catalog.application())) throw new BillingUnavailableError();
  }

  private async updatePlan(item: CatalogItemData): Promise<void> {
    const key = item.kind === "plan" ? PLAN_ITEM_CODE.exec(item.itemCode)?.[1] : undefined;
    if (!key) return;
    const limit = (name: string): number | null =>
      (item.limits[name] as number | undefined) ?? null;
    await this.plans.updateLimits(key as "basico" | "crecimiento" | "cadena", {
      maxUsers: limit("maxUsers"),
      maxBranches: limit("maxBranches"),
      maxRoles: limit("maxRoles"),
      whatsappMonthlyQuota: limit("whatsappMonthlyQuota"),
    });
  }

  private async applyOrSkip(kind: CatalogKind, payload: unknown): Promise<void> {
    try {
      await this.apply(kind, payload);
    } catch (error) {
      if (!(error instanceof InvalidCatalogElementError)) throw error;
      logger.error("Elemento del catálogo saltado", { kind, field: error.field });
    }
  }

  /**
   * Un evento inválido se registra y se confirma: reintentarlo no lo arregla y la foto
   * siguiente trae el estado completo. Un tipo desconocido se ignora.
   */
  private async receive(message: InboundMessage): Promise<void> {
    const kind = KIND_BY_EVENT[message.type];
    if (kind) await this.applyOrSkip(kind, message.data);
  }

  private async snapshotLoop(intervalMs: number, signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      try {
        await this.syncSnapshot();
      } catch (error) {
        logger.warn("No se pudo actualizar la copia del catálogo", error);
      }
      await pause(intervalMs, signal);
    }
  }
}
