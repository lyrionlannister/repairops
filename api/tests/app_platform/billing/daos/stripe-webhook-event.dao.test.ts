import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { StripeWebhookEvent } from "../../../../src/app_platform/billing/entities/stripe-webhook-event.entity.js";
import { StripeWebhookEventDao } from "../../../../src/app_platform/billing/daos/stripe-webhook-event.dao.js";

// Integration test contra Postgres real: el reclamo es SQL atómico
// (INSERT ... ON CONFLICT ... WHERE), no se puede probar con mocks.
// OWASP M6: pending -> failed reprocesa en el reintento, done descarta,
// pending abandonado (lease vencido) se puede reclamar de nuevo.
describe("StripeWebhookEventDao claim con estado (OWASP M6)", () => {
  let dao: StripeWebhookEventDao;
  const base = Date.now();

  beforeAll(async () => {
    await AppDataSource.initialize();
    dao = new StripeWebhookEventDao(AppDataSource.getRepository(StripeWebhookEvent));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("nuevo -> claimed; duplicado en curso -> in-progress; tras failed el reintento reclama", async () => {
    const eventId = `evt_m6_${base}_a`;
    expect(await dao.claim(eventId, "invoice.payment_succeeded")).toBe("claimed");
    expect(await dao.claim(eventId, "invoice.payment_succeeded")).toBe("in-progress");

    await dao.markFailed(eventId, new Error("fallo transitorio"));
    expect(await dao.claim(eventId, "invoice.payment_succeeded")).toBe("claimed");
  });

  it("tras markDone el duplicado se descarta como done y no se reprocesa", async () => {
    const eventId = `evt_m6_${base}_b`;
    expect(await dao.claim(eventId, "customer.subscription.deleted")).toBe("claimed");
    await dao.markDone(eventId);
    expect(await dao.claim(eventId, "customer.subscription.deleted")).toBe("done");
  });

  it("un pending abandonado (lease vencido) se reclama de nuevo y suma intentos", async () => {
    const eventId = `evt_m6_${base}_c`;
    expect(await dao.claim(eventId, "checkout.session.completed")).toBe("claimed");
    await AppDataSource.query(
      `UPDATE "stripe_webhook_events"
          SET "claimed_at" = CURRENT_TIMESTAMP - INTERVAL '10 minutes'
        WHERE "stripe_event_id" = $1`,
      [eventId],
    );
    expect(await dao.claim(eventId, "checkout.session.completed")).toBe("claimed");

    const rows: Array<{ attempts: number; status: string }> = await AppDataSource.query(
      `SELECT "attempts", "status" FROM "stripe_webhook_events" WHERE "stripe_event_id" = $1`,
      [eventId],
    );
    expect(rows[0]).toEqual({ attempts: 2, status: "pending" });
  });
});
