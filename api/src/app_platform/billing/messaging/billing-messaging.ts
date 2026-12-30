import { singleton } from "tsyringe";
import { billingEnv } from "../../../core/config/env.js";
import type { InvoicingResultsHandler } from "../services/invoicing-results.handler.js";
import type { PaymentResultsHandler } from "../services/payment-results.handler.js";
import { AmqpConnection } from "./amqp-connection.js";

const PAYMENT_RESULTS_QUEUE = "payments.results.repairops";
const INVOICING_RESULTS_QUEUE = "invoicing.results.repairops";

/** Las conexiones con los vhosts de pagos, facturación y catálogo. */
@singleton()
export class BillingMessaging {
  readonly payments: AmqpConnection;
  readonly invoicing: AmqpConnection;
  readonly catalog: AmqpConnection;

  /** @throws {Error} Si falta la configuración de cobro; ver `billingConfigured`. */
  constructor() {
    const env = billingEnv();
    this.payments = new AmqpConnection(env.paymentsRabbitUrl, "payments");
    this.invoicing = new AmqpConnection(env.invoicingRabbitUrl, "invoicing");
    this.catalog = new AmqpConnection(env.catalogRabbitUrl, "catalog");
  }

  /** Aplica los resultados de pagos, en segundo plano hasta `close`. */
  consumePaymentResults(handler: PaymentResultsHandler): void {
    this.payments.consume(PAYMENT_RESULTS_QUEUE, (message) => handler.handle(message));
  }

  /** Aplica los resultados de facturación, en segundo plano hasta `close`. */
  consumeInvoicingResults(handler: InvoicingResultsHandler): void {
    this.invoicing.consume(INVOICING_RESULTS_QUEUE, (message) => handler.handle(message));
  }

  async close(): Promise<void> {
    await Promise.all([this.payments.close(), this.invoicing.close(), this.catalog.close()]);
  }
}
