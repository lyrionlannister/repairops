import { singleton } from "tsyringe";
import { billingEnv } from "../../../core/config/env.js";
import { AmqpConnection } from "./amqp-connection.js";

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

  async close(): Promise<void> {
    await Promise.all([this.payments.close(), this.invoicing.close(), this.catalog.close()]);
  }
}
