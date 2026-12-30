import "reflect-metadata";
import { container, type DependencyContainer } from "tsyringe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../../../src/core/logging/logger.js";
import { CatalogSyncService } from "../../../../src/app_platform/billing/catalog/catalog-sync.service.js";
import { BillingMessaging } from "../../../../src/app_platform/billing/messaging/billing-messaging.js";
import { OutboxRelayService } from "../../../../src/app_platform/billing/messaging/outbox-relay.service.js";
import { PaymentResultsHandler } from "../../../../src/app_platform/billing/services/payment-results.handler.js";
import { InvoicingResultsHandler } from "../../../../src/app_platform/billing/services/invoicing-results.handler.js";
import { startBilling } from "../../../../src/app_platform/billing/services/billing-runtime.js";

const VARIABLES = [
  "PAYMENTS_API_URL",
  "PAYMENTS_API_KEY",
  "PAYMENTS_RABBITMQ_URL",
  "INVOICING_RABBITMQ_URL",
  "CATALOG_API_URL",
  "CATALOG_API_KEY",
  "CATALOG_RABBITMQ_URL",
];

describe("arranque del cobro", () => {
  const catalog = { start: vi.fn(), stop: vi.fn() };
  const relay = { start: vi.fn(), stop: vi.fn() };
  const messaging = {
    consumePaymentResults: vi.fn(),
    consumeInvoicingResults: vi.fn(),
    close: vi.fn(),
  };
  const payments = {};
  const invoicing = {};
  let dependencies: DependencyContainer;

  beforeEach(() => {
    vi.resetAllMocks();
    for (const name of VARIABLES) vi.stubEnv(name, "amqp://user:s3cr3t@localhost");
    dependencies = container.createChildContainer();
    dependencies.registerInstance(CatalogSyncService, catalog as never);
    dependencies.registerInstance(OutboxRelayService, relay as never);
    dependencies.registerInstance(BillingMessaging, messaging as never);
    dependencies.registerInstance(PaymentResultsHandler, payments as never);
    dependencies.registerInstance(InvoicingResultsHandler, invoicing as never);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sin configuración avisa qué variable falta, sin su valor, y no arranca nada", async () => {
    vi.stubEnv("CATALOG_API_KEY", "");
    const warned = vi.spyOn(logger, "warn");

    await startBilling(dependencies)();

    expect(warned).toHaveBeenCalledTimes(1);
    expect(warned).toHaveBeenCalledWith(expect.any(String), {
      reason: "Falta la variable de entorno CATALOG_API_KEY",
    });
    expect(catalog.start).not.toHaveBeenCalled();
    expect(relay.start).not.toHaveBeenCalled();
    expect(messaging.consumePaymentResults).not.toHaveBeenCalled();
    expect(messaging.close).not.toHaveBeenCalled();
  });

  it("configurado arranca el catálogo, el outbox y los dos consumidores", () => {
    startBilling(dependencies);

    expect(catalog.start).toHaveBeenCalledOnce();
    expect(relay.start).toHaveBeenCalledOnce();
    expect(messaging.consumePaymentResults).toHaveBeenCalledWith(payments);
    expect(messaging.consumeInvoicingResults).toHaveBeenCalledWith(invoicing);
  });

  it("un fallo al arrancar se registra y no se propaga", () => {
    catalog.start.mockImplementation(() => {
      throw new Error("Invalid URL");
    });
    const logged = vi.spyOn(logger, "error");

    expect(() => startBilling(dependencies)).not.toThrow();
    expect(logged).toHaveBeenCalledWith(expect.any(String), { reason: "Invalid URL" });
  });

  it("no cierra la mensajería hasta que el outbox termina de publicar", async () => {
    let published: () => void = () => undefined;
    relay.stop.mockReturnValue(new Promise<void>((resolve) => (published = resolve)));
    const stopping = startBilling(dependencies)();

    await new Promise((resolve) => setImmediate(resolve));
    expect(messaging.close).not.toHaveBeenCalled();

    published();
    await stopping;
    expect(messaging.close).toHaveBeenCalledOnce();
  });

  it("detener espera al outbox, al catálogo y a las entregas en curso", async () => {
    let finish: () => void = () => undefined;
    messaging.close.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const stop = startBilling(dependencies);
    let stopped = false;

    const stopping = stop().then(() => (stopped = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(relay.stop).toHaveBeenCalled();
    expect(catalog.stop).toHaveBeenCalled();
    expect(stopped).toBe(false);

    finish();
    await stopping;
  });
});
