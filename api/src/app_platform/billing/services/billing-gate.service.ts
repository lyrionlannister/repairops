import { singleton } from "tsyringe";
import { billingConfigured } from "../../../core/config/env.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { CatalogSyncService } from "../catalog/catalog-sync.service.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { Subscription } from "../entities/subscription.entity.js";
import { BillingUnavailableError } from "../errors/billing-unavailable.error.js";
import { MissingSubscriptionError } from "./plan-limit.service.js";

/** Condiciones que debe cumplir el taller activo antes de hablar con pagos. */
@singleton()
export class BillingGateService {
  constructor(
    private catalogSync: CatalogSyncService,
    private subscriptions: SubscriptionDao,
  ) {}

  /** @throws {BillingUnavailableError} Si falta la configuración de cobro. */
  requireConfigured(): void {
    if (!billingConfigured()) throw new BillingUnavailableError();
  }

  /**
   * La suscripción local del taller, con su plan y su taller, si puede cobrarse.
   *
   * @throws {BillingUnavailableError} Sin configuración o sin copia del catálogo.
   * @throws {MissingSubscriptionError}
   * @throws {BusinessError} 409 `PLATFORM_PLAN` si es el taller de la plataforma.
   */
  async requireChargeable(): Promise<Subscription> {
    this.requireConfigured();
    await this.catalogSync.requireReady();
    const subscription = await this.subscriptions.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    if (subscription.plan?.key === "platform") {
      throw new BusinessError("El plan de plataforma no se cobra.", 409, "PLATFORM_PLAN");
    }
    return subscription;
  }
}
