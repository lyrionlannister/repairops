import { container, type DependencyContainer } from "tsyringe";
import { billingEnv } from "../../../core/config/env.js";
import { logger } from "../../../core/logging/logger.js";
import { CatalogSyncService } from "../catalog/catalog-sync.service.js";
import { BillingMessaging } from "../messaging/billing-messaging.js";
import { OutboxRelayService } from "../messaging/outbox-relay.service.js";
import { InvoicingResultsHandler } from "./invoicing-results.handler.js";
import { PaymentResultsHandler } from "./payment-results.handler.js";

/** Detiene lo arrancado y espera lo que esté en curso. */
export type StopBilling = () => Promise<void>;

/**
 * Arranca la copia del catálogo, la publicación del outbox y los consumidores de resultados.
 * Sin la configuración completa no arranca nada y avisa qué variable falta. Un fallo al
 * arrancar se registra y no se propaga: el resto de la API sigue atendiendo. Del error solo
 * se registra el mensaje, porque el objeto puede llevar la URL con su contraseña.
 *
 * @returns Lo que hay que esperar antes de cerrar la base de datos.
 */
export function startBilling(dependencies: DependencyContainer = container): StopBilling {
  const stops: StopBilling[] = [];
  const stop: StopBilling = async () => {
    await Promise.allSettled(stops.map((part) => part()));
  };

  try {
    billingEnv();
  } catch (error) {
    logger.warn("Cobro deshabilitado", { reason: (error as Error).message });
    return stop;
  }

  try {
    const catalog = dependencies.resolve(CatalogSyncService);
    const relay = dependencies.resolve(OutboxRelayService);
    const messaging = dependencies.resolve(BillingMessaging);
    stops.push(
      async () => catalog.stop(),
      async () => relay.stop(),
      () => messaging.close(),
    );
    catalog.start();
    relay.start();
    messaging.consumePaymentResults(dependencies.resolve(PaymentResultsHandler));
    messaging.consumeInvoicingResults(dependencies.resolve(InvoicingResultsHandler));
  } catch (error) {
    logger.error("No se pudo arrancar el cobro", { reason: (error as Error).message });
  }
  return stop;
}
