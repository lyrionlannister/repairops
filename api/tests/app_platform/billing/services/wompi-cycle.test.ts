import "reflect-metadata";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { allowSystemScope, runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { WompiChargeService } from "../../../../src/app_platform/billing/services/wompi-charge.service.js";
import { WompiRenewalService } from "../../../../src/app_platform/billing/services/wompi-renewal.service.js";
import { WompiWebhookService } from "../../../../src/app_platform/billing/services/wompi-webhook.service.js";
import type { BillingNoticeService } from "../../../../src/app_platform/billing/services/billing-notice.service.js";
import { isValidEventChecksum, type WompiEvent } from "../../../../src/app_platform/billing/clients/wompi.client.js";
import { billingDaos } from "../../../support/billing-gateways.js";
import { setupWompiTenant } from "../../../support/wompi-tenant.js";
import { setWompiTestEnv, wompiClientNetworkMock } from "../../../support/wompi-client.mock.js";

vi.mock("../../../../src/app_platform/billing/clients/wompi.client.js", async (importOriginal) =>
  (await import("../../../support/wompi-client.mock.js")).wompiClientModuleMock(importOriginal),
);
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

const DAY = 86400000;

describe("Ciclo de cobro de Wompi (Postgres real)", () => {
  const stamp = Date.now();
  let seq = 0;
  let daos: ReturnType<typeof billingDaos>;
  let renewal: WompiRenewalService;
  let webhook: WompiWebhookService;
  const notifyOwners = vi.fn().mockResolvedValue(undefined);

  const periodEnd = new Date("2026-12-01T12:00:00.000Z");

  async function coTenant(
    extras = { users: 0, branches: 0 },
    billingInterval: "month" | "year" = "month",
    currentPeriodEnd = periodEnd,
  ) {
    const tenantId = `${stamp}${++seq}`;
    const { subscriptionId } = await setupWompiTenant(AppDataSource, tenantId, {
      planKey: "basico",
      billingInterval,
      status: "trialing",
      currentPeriodEnd,
      extraUsers: extras.users,
      extraBranches: extras.branches,
    });
    return { tenantId, subscriptionId };
  }

  const addSource = (tenantId: string, brand: "MASTERCARD" | "VISA") =>
    runWithTenant(tenantId, () =>
      daos.wompiPaymentSourceDao.replaceActive({
        wompiSourceId: `${stamp}${++seq}`,
        type: "CARD",
        brand,
        lastFour: "4242",
        expMonth: 12,
        expYear: 2030,
        customerEmail: "dueno@test.local",
        autoCharge: brand === "MASTERCARD",
      }),
    );

  const renewAt = async (tenantId: string, now: Date) => {
    const [subscription] = (
      await allowSystemScope(() => daos.subscriptionDao.findDueWompiAcrossTenants(now))
    ).filter((s) => s.tenantId === tenantId);
    if (subscription) await runWithTenant(tenantId, () => renewal.renew(subscription, now));
  };

  type ChargeRow = { channel: string; status: string; amount: string; baseAmount: string; taxAmount: string };
  const charges = (tenantId: string) =>
    AppDataSource.query<ChargeRow[]>(
      `SELECT channel, status, amount::text, base_amount::text AS "baseAmount", tax_amount::text AS "taxAmount"
       FROM wompi_charges WHERE tenant_id = $1 ORDER BY id`,
      [tenantId],
    );

  const subscription = async (tenantId: string) =>
    (
      await AppDataSource.query(
        `SELECT status, current_period_start AS "start", current_period_end AS "end"
         FROM subscriptions WHERE tenant_id = $1`,
        [tenantId],
      )
    )[0] as { status: string; start: Date; end: Date };

  const transaction = (status: string, amountInCents = 5343100) => ({
    id: `tx_${++seq}`,
    status,
    reference: "",
    amount_in_cents: amountInCents,
    currency: "COP",
    status_message: status === "DECLINED" ? "Fondos insuficientes" : null,
  });

  function signedEvent(tx: { id: string; status: string; amount_in_cents: number; reference: string }): WompiEvent {
    const timestamp = 1781055385;
    const event: WompiEvent = {
      event: "transaction.updated",
      data: { transaction: tx },
      environment: "test",
      signature: {
        properties: ["transaction.id", "transaction.status", "transaction.amount_in_cents"],
        checksum: createHash("sha256")
          .update(`${tx.id}${tx.status}${tx.amount_in_cents}${timestamp}${process.env.WOMPI_EVENTS_SECRET}`)
          .digest("hex"),
      },
      timestamp,
      sent_at: new Date().toISOString(),
    };
    expect(isValidEventChecksum(event, process.env.WOMPI_EVENTS_SECRET!)).toBe(true);
    return event;
  }

  beforeAll(async () => {
    setWompiTestEnv();
    await AppDataSource.initialize();
    daos = billingDaos(AppDataSource);
    const chargeService = new WompiChargeService(
      daos.wompiChargeDao,
      daos.wompiPriceDao,
      daos.subscriptionDao,
    );
    renewal = new WompiRenewalService(
      daos.subscriptionDao,
      daos.wompiChargeDao,
      daos.wompiPaymentSourceDao,
      chargeService,
      { notifyOwners } as unknown as BillingNoticeService,
    );
    webhook = new WompiWebhookService(daos.wompiChargeDao, chargeService);
  });

  beforeEach(() => {
    notifyOwners.mockClear();
    wompiClientNetworkMock.createSourceTransaction.mockReset();
    wompiClientNetworkMock.findTransactionsByReference.mockReset().mockResolvedValue([]);
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("Mastercard aprobada: cobra plan + IVA en centavos y avanza un mes", async () => {
    const { tenantId } = await coTenant();
    await addSource(tenantId, "MASTERCARD");
    wompiClientNetworkMock.createSourceTransaction.mockResolvedValue(transaction("APPROVED"));

    await renewAt(tenantId, new Date(periodEnd.getTime() + 60_000));

    expect(wompiClientNetworkMock.createSourceTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ amountInCents: "5343100", currency: "COP" }),
    );
    expect(await charges(tenantId)).toEqual([
      { channel: "auto", status: "approved", amount: "53431.00", baseAmount: "44900.00", taxAmount: "8531.00" },
    ]);
    const sub = await subscription(tenantId);
    expect(sub.status).toBe("active");
    expect(sub.start.toISOString()).toBe(periodEnd.toISOString());
    expect(sub.end.toISOString()).toBe("2027-01-01T12:00:00.000Z");
  });

  it("extras mensuales se suman al cobro; en plan anual no", async () => {
    const monthly = await coTenant({ users: 2, branches: 1 });
    const yearly = await coTenant({ users: 2, branches: 1 }, "year");
    for (const { tenantId } of [monthly, yearly]) {
      await addSource(tenantId, "MASTERCARD");
    }
    wompiClientNetworkMock.createSourceTransaction.mockImplementation(
      (input: { amountInCents: string }) =>
        Promise.resolve(transaction("APPROVED", Number(input.amountInCents))),
    );

    await renewAt(monthly.tenantId, new Date(periodEnd.getTime() + 60_000));
    await renewAt(yearly.tenantId, new Date(periodEnd.getTime() + 60_000));

    // 53431 + 2 × 11781 + 41531
    expect((await charges(monthly.tenantId))[0].amount).toBe("118524.00");
    expect((await charges(yearly.tenantId))[0].amount).toBe("534310.00");
    expect((await subscription(yearly.tenantId)).end.toISOString()).toBe("2027-12-01T12:00:00.000Z");
  });

  it("Visa: no cobra solo, manda Web Checkout y el webhook firmado acredita una sola vez", async () => {
    const { tenantId } = await coTenant();
    await addSource(tenantId, "VISA");

    await renewAt(tenantId, new Date(periodEnd.getTime() + 60_000));
    await renewAt(tenantId, new Date(periodEnd.getTime() + 2 * 60_000));

    expect(wompiClientNetworkMock.createSourceTransaction).not.toHaveBeenCalled();
    expect(await charges(tenantId)).toHaveLength(1);
    expect(notifyOwners).toHaveBeenCalledTimes(1);
    const url = new URL(notifyOwners.mock.calls[0][0].action.url);
    expect(url.searchParams.get("amount-in-cents")).toBe("5343100");
    expect((await subscription(tenantId)).status).toBe("past_due");

    const [{ reference }] = await AppDataSource.query(
      `SELECT reference FROM wompi_charges WHERE tenant_id = $1`,
      [tenantId],
    );
    const event = signedEvent({ ...transaction("APPROVED"), reference });
    await webhook.handle(event);
    const afterFirst = await subscription(tenantId);
    await webhook.handle(event);

    expect(afterFirst.status).toBe("active");
    expect(afterFirst.end.toISOString()).toBe("2027-01-01T12:00:00.000Z");
    expect((await subscription(tenantId)).end.toISOString()).toBe("2027-01-01T12:00:00.000Z");
  });

  it("un evento con monto distinto al cobro no acredita nada", async () => {
    const { tenantId } = await coTenant();
    await renewAt(tenantId, new Date(periodEnd.getTime() + 60_000));
    const [{ reference }] = await AppDataSource.query(
      `SELECT reference FROM wompi_charges WHERE tenant_id = $1`,
      [tenantId],
    );

    await webhook.handle(signedEvent({ ...transaction("APPROVED", 100), reference }));

    expect((await charges(tenantId))[0].status).toBe("pending");
    expect((await subscription(tenantId)).status).toBe("past_due");
  });

  it("rechazos: reintenta los días 1, 3 y 5, pasa a Web Checkout y cancela pasada la gracia", async () => {
    const { tenantId } = await coTenant();
    await addSource(tenantId, "MASTERCARD");
    wompiClientNetworkMock.createSourceTransaction.mockImplementation(() =>
      Promise.resolve(transaction("DECLINED")),
    );
    const at = (days: number) => new Date(periodEnd.getTime() + days * DAY + 60_000);

    await renewAt(tenantId, at(0));
    await renewAt(tenantId, at(0.5));
    expect(wompiClientNetworkMock.createSourceTransaction).toHaveBeenCalledTimes(1);
    expect((await subscription(tenantId)).status).toBe("past_due");

    for (const day of [1, 3, 5]) await renewAt(tenantId, at(day));
    expect(wompiClientNetworkMock.createSourceTransaction).toHaveBeenCalledTimes(4);

    await renewAt(tenantId, at(6));
    expect((await charges(tenantId)).map((c) => `${c.channel}:${c.status}`)).toEqual([
      "auto:declined",
      "auto:declined",
      "auto:declined",
      "auto:declined",
      "checkout:pending",
    ]);
    expect((await subscription(tenantId)).status).toBe("past_due");

    await renewAt(tenantId, at(8));
    expect((await subscription(tenantId)).status).toBe("canceled");
    expect(notifyOwners).toHaveBeenLastCalledWith(
      expect.objectContaining({ subject: "Tu suscripción de RepairOps fue suspendida" }),
    );
  });

  it("un cobro automático sin respuesta se reconcilia por referencia, nunca se reintenta a ciegas", async () => {
    const start = new Date(periodEnd.getTime() + 60_000);
    const { tenantId } = await coTenant();
    await addSource(tenantId, "MASTERCARD");
    wompiClientNetworkMock.createSourceTransaction.mockResolvedValue(transaction("PENDING"));

    await renewAt(tenantId, start);
    expect((await charges(tenantId))[0].status).toBe("pending");

    await renewAt(tenantId, start);
    expect(wompiClientNetworkMock.findTransactionsByReference).not.toHaveBeenCalled();

    await AppDataSource.query(
      `UPDATE wompi_charges SET fecha_creacion = fecha_creacion - interval '20 minutes' WHERE tenant_id = $1`,
      [tenantId],
    );
    wompiClientNetworkMock.findTransactionsByReference.mockResolvedValue([transaction("APPROVED")]);
    await renewAt(tenantId, start);

    expect(wompiClientNetworkMock.createSourceTransaction).toHaveBeenCalledTimes(1);
    expect((await charges(tenantId))[0].status).toBe("approved");
    expect((await subscription(tenantId)).status).toBe("active");
  });
});
