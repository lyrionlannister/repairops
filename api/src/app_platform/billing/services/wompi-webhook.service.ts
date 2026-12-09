import { singleton } from "tsyringe";
import { allowSystemScope, runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { WompiChargeDao } from "../daos/wompi-charge.dao.js";
import type { WompiEvent, WompiTransaction } from "../clients/wompi.client.js";
import { toCents, WompiChargeService } from "./wompi-charge.service.js";

@singleton()
export class WompiWebhookService {
  constructor(
    private wompiChargeDao: WompiChargeDao,
    private wompiChargeService: WompiChargeService,
  ) {}

  // Idempotente sin tabla de eventos (Wompi no manda un id de evento): el
  // cobro solo pasa de pending a final una vez (WompiChargeDao.settlePending),
  // así un evento reintentado no vuelve a avanzar el periodo.
  async handle(event: WompiEvent): Promise<void> {
    if (event.event !== "transaction.updated") return;
    const transaction = event.data["transaction"] as WompiTransaction | undefined;
    if (!transaction?.reference) return;

    const charge = await allowSystemScope(() =>
      this.wompiChargeDao.findByReferenceAcrossTenants(transaction.reference),
    );
    if (!charge) {
      console.warn("Evento de Wompi sin cobro local para la referencia recibida");
      return;
    }
    if (String(transaction.amount_in_cents) !== toCents(charge.amount)) {
      console.error(`Evento de Wompi con monto distinto al cobro ${charge.id}: se ignora`);
      return;
    }
    await runWithTenant(charge.tenantId, () =>
      this.wompiChargeService.settle(
        charge,
        transaction.status,
        transaction.id,
        transaction.status_message ?? null,
      ),
    );
  }
}
