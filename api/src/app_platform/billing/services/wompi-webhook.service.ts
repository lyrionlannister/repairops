import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { allowSystemScope, runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { WompiChargeDao } from "../daos/wompi-charge.dao.js";
import type { WompiEvent, WompiTransaction } from "../clients/wompi.client.js";
import { WompiChargeService } from "./wompi-charge.service.js";

@singleton()
export class WompiWebhookService {
  constructor(
    private wompiChargeDao: WompiChargeDao,
    private wompiChargeService: WompiChargeService,
  ) {}

  // Idempotente sin tabla de eventos (Wompi no manda un id de evento): el
  // cobro se aprueba una sola vez (WompiChargeDao.settle), así un evento
  // reintentado no vuelve a avanzar el periodo.
  async handle(event: WompiEvent): Promise<void> {
    if (event.event !== "transaction.updated") return;
    const transaction = event.data["transaction"] as WompiTransaction | undefined;
    if (!transaction?.reference) return;

    const charge = await allowSystemScope(() =>
      this.wompiChargeDao.findByReferenceAcrossTenants(transaction.reference),
    );
    if (!charge) {
      logger.warn("Evento de Wompi sin cobro local para la referencia recibida");
      return;
    }
    await runWithTenant(charge.tenantId, () =>
      this.wompiChargeService.settle(charge, transaction),
    );
  }
}
