import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { BillingWebhookService } from "../../../../src/app_platform/billing/services/billing-webhook.service.js";
import type { StripeWebhookEventDao } from "../../../../src/app_platform/billing/daos/stripe-webhook-event.dao.js";
import type { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import type { StripeInvoicePaymentDao } from "../../../../src/app_platform/billing/daos/stripe-invoice-payment.dao.js";
import type { StripePriceDao } from "../../../../src/app_platform/billing/daos/stripe-price.dao.js";
import type { WhatsappMessagePackageDao } from "../../../../src/messaging/whatsapp-official/daos/whatsapp-message-package.dao.js";

// Mock compartido de Stripe: ver tests/support/stripe-client.mock.ts.
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);

// DAO fake con la misma máquina de estados que el real (pending/done/failed):
// lo que se prueba aquí es el flujo del servicio; el SQL atómico del reclamo
// se prueba contra Postgres en stripe-webhook-event.dao.test.ts.
class FakeStripeWebhookEventDao {
  status: "pending" | "done" | "failed" | null = null;

  async claim(): Promise<"claimed" | "done" | "in-progress"> {
    if (this.status === "done") return "done";
    if (this.status === "pending") return "in-progress";
    this.status = "pending";
    return "claimed";
  }

  async markDone(): Promise<void> {
    this.status = "done";
  }

  async markFailed(): Promise<void> {
    this.status = "failed";
  }
}

const deletedEvent = {
  id: "evt_test_m6",
  type: "customer.subscription.deleted",
  data: { object: { id: "sub_stripe_1", customer: "cus_test" } },
} as unknown as Stripe.Event;

function makeService(update: ReturnType<typeof vi.fn>) {
  const eventDao = new FakeStripeWebhookEventDao();
  const subscriptionDao = {
    findByStripeCustomerIdAcrossTenants: vi.fn().mockResolvedValue({
      id: "sub-1",
      tenantId: "1",
      stripeSubscriptionId: "sub_stripe_1",
      stripeExtrasSubscriptionId: null,
    }),
    update,
  } as unknown as SubscriptionDao;
  const service = new BillingWebhookService(
    eventDao as unknown as StripeWebhookEventDao,
    subscriptionDao,
    {} as StripeInvoicePaymentDao,
    {} as StripePriceDao,
    {} as WhatsappMessagePackageDao,
  );
  return { service, eventDao };
}

// OWASP M6: un fallo al procesar no debe perder el evento -- el reintento de
// Stripe reprocesa; solo el duplicado ya `done` se descarta.
describe("BillingWebhookService idempotencia con estado (OWASP M6)", () => {
  it("si el procesamiento falla, el reintento de Stripe reprocesa y marca done", async () => {
    const update = vi
      .fn()
      .mockRejectedValueOnce(new Error("BD caída"))
      .mockResolvedValue(undefined);
    const { service, eventDao } = makeService(update);

    await expect(service.handle(deletedEvent)).rejects.toThrow("BD caída");
    expect(eventDao.status).toBe("failed");
    expect(update).toHaveBeenCalledTimes(1);

    await service.handle(deletedEvent);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith("sub-1", { status: "canceled" });
    expect(eventDao.status).toBe("done");
  });

  it("un duplicado ya done se descarta sin reprocesar", async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const { service, eventDao } = makeService(update);

    await service.handle(deletedEvent);
    await service.handle(deletedEvent);

    expect(update).toHaveBeenCalledTimes(1);
    expect(eventDao.status).toBe("done");
  });

  it("un duplicado mientras otro proceso lo procesa responde error (500: Stripe reintenta)", async () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const { service, eventDao } = makeService(update);
    eventDao.status = "pending";

    await expect(service.handle(deletedEvent)).rejects.toThrow("ya se está procesando");
    expect(update).not.toHaveBeenCalled();
  });
});
