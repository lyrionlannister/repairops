import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { allowSystemScope, runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { billingDaos } from "../../../support/billing-gateways.js";
import { setupWompiTenant } from "../../../support/wompi-tenant.js";
import type { NewWompiPaymentSource } from "../../../../src/app_platform/billing/daos/wompi-payment-source.dao.js";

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

describe("DAOs de Wompi: aislamiento por tenant", () => {
  const stamp = Date.now();
  const tenantA = `${stamp}1`;
  const tenantB = `${stamp}2`;
  let daos: ReturnType<typeof billingDaos>;
  let subA: { subscriptionId: string; planId: string };
  let subB: { subscriptionId: string; planId: string };
  let seq = 0;

  const source = (brand: string): NewWompiPaymentSource => ({
    wompiSourceId: `${stamp}${++seq}`,
    type: "CARD",
    brand,
    lastFour: "4242",
    expMonth: 12,
    expYear: 2030,
    customerEmail: "dueno@test.local",
    autoCharge: brand === "MASTERCARD",
  });

  const newCharge = (sub: { subscriptionId: string; planId: string }, periodStart: Date) => ({
    subscriptionId: sub.subscriptionId,
    reference: `ro_test_${stamp}_${++seq}`,
    channel: "auto" as const,
    planId: sub.planId,
    billingInterval: "month" as const,
    extraUsers: 0,
    extraBranches: 0,
    periodStart,
    periodEnd: new Date(periodStart.getTime() + 30 * 86400000),
    baseAmount: "44900.00",
    taxAmount: "8531.00",
    amount: "53431.00",
    currency: "COP" as const,
    status: "pending" as const,
    paymentSourceId: null,
  });

  beforeAll(async () => {
    await AppDataSource.initialize();
    daos = billingDaos(AppDataSource);
    const due = new Date(Date.now() + 86400000);
    subA = await setupWompiTenant(AppDataSource, tenantA, {
      planKey: "basico",
      billingInterval: "month",
      status: "active",
      currentPeriodEnd: due,
    });
    subB = await setupWompiTenant(AppDataSource, tenantB, {
      planKey: "basico",
      billingInterval: "month",
      status: "active",
      currentPeriodEnd: due,
    });
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("findActive solo ve la fuente de pago del propio tenant", async () => {
    await runWithTenant(tenantA, () => daos.wompiPaymentSourceDao.replaceActive(source("MASTERCARD")));

    const fromA = await runWithTenant(tenantA, () => daos.wompiPaymentSourceDao.findActive());
    const fromB = await runWithTenant(tenantB, () => daos.wompiPaymentSourceDao.findActive());

    expect(fromA?.brand).toBe("MASTERCARD");
    expect(fromB).toBeNull();
  });

  it("replaceActive deja una sola fuente activa y no toca la del otro tenant", async () => {
    await runWithTenant(tenantB, () => daos.wompiPaymentSourceDao.replaceActive(source("VISA")));
    await runWithTenant(tenantA, () => daos.wompiPaymentSourceDao.replaceActive(source("VISA")));

    const rows = await AppDataSource.query(
      `SELECT tenant_id::text AS "tenantId", brand, status FROM wompi_payment_sources
       WHERE tenant_id IN ($1, $2) ORDER BY id`,
      [tenantA, tenantB],
    );
    expect(rows).toEqual([
      { tenantId: tenantA, brand: "MASTERCARD", status: "replaced" },
      { tenantId: tenantB, brand: "VISA", status: "active" },
      { tenantId: tenantA, brand: "VISA", status: "active" },
    ]);
  });

  it("findForPeriod y findById no devuelven cobros de otro tenant", async () => {
    const periodStart = new Date("2026-12-01T00:00:00.000Z");
    const charge = await runWithTenant(tenantA, () =>
      daos.wompiChargeDao.create(newCharge(subA, periodStart)),
    );

    const fromB = await runWithTenant(tenantB, () => daos.wompiChargeDao.findById(charge.id));
    const forPeriodB = await runWithTenant(tenantB, () =>
      daos.wompiChargeDao.findForPeriod(subA.subscriptionId, periodStart),
    );
    const forPeriodA = await runWithTenant(tenantA, () =>
      daos.wompiChargeDao.findForPeriod(subA.subscriptionId, periodStart),
    );

    expect(fromB).toBeNull();
    expect(forPeriodB).toEqual([]);
    expect(forPeriodA.map((c) => c.id)).toEqual([charge.id]);
    await runWithTenant(tenantA, () =>
      daos.wompiChargeDao.settle(charge.id, "expired", { wompiTransactionId: null, statusMessage: null }),
    );
  });

  it("settle no resuelve un cobro de otro tenant y solo resuelve una vez", async () => {
    const charge = await runWithTenant(tenantB, () =>
      daos.wompiChargeDao.create(newCharge(subB, new Date("2026-11-01T00:00:00.000Z"))),
    );
    const details = { wompiTransactionId: "tx-1", statusMessage: null };

    const byOther = await runWithTenant(tenantA, () =>
      daos.wompiChargeDao.settle(charge.id, "approved", details),
    );
    const first = await runWithTenant(tenantB, () =>
      daos.wompiChargeDao.settle(charge.id, "approved", details),
    );
    const second = await runWithTenant(tenantB, () =>
      daos.wompiChargeDao.settle(charge.id, "declined", details),
    );

    expect(byOther).toBeNull();
    expect(first?.status).toBe("approved");
    expect(first?.settledAt).toBeInstanceOf(Date);
    expect(second).toBeNull();
  });

  it("findOpen, attachTransaction y periodAlreadyPaid no cruzan de tenant", async () => {
    const charge = await runWithTenant(tenantB, () =>
      daos.wompiChargeDao.create(newCharge(subB, new Date("2027-01-01T00:00:00.000Z"))),
    );
    const paid = await runWithTenant(tenantB, async () => {
      await daos.wompiChargeDao.settle(charge.id, "approved", {
        wompiTransactionId: "tx-2",
        statusMessage: null,
      });
      return daos.wompiChargeDao.create(newCharge(subB, new Date("2027-01-01T00:00:00.000Z")));
    });

    await runWithTenant(tenantA, () => daos.wompiChargeDao.attachTransaction(paid.id, "tx-ajena"));

    expect(await runWithTenant(tenantA, () => daos.wompiChargeDao.findOpen(subB.subscriptionId))).toBeNull();
    expect(
      (await runWithTenant(tenantB, () => daos.wompiChargeDao.findOpen(subB.subscriptionId)))
        ?.wompiTransactionId,
    ).toBeNull();
    expect(await runWithTenant(tenantA, () => daos.wompiChargeDao.periodAlreadyPaid(paid))).toBe(false);
    expect(await runWithTenant(tenantB, () => daos.wompiChargeDao.periodAlreadyPaid(paid))).toBe(true);
  });

  it("la base rechaza un segundo cobro abierto de la misma suscripción", async () => {
    await expect(
      runWithTenant(tenantB, () =>
        daos.wompiChargeDao.create(newCharge(subB, new Date("2027-02-01T00:00:00.000Z"))),
      ),
    ).rejects.toThrow(/UQ_wompi_charges_open/);
  });

  it("una tarjeta pendiente no se ve, activa ni cierra desde otro tenant", async () => {
    const sources = daos.wompiPaymentSourceDao;
    const pending = await runWithTenant(tenantA, () => sources.createPending(source("MASTERCARD")));

    expect(await runWithTenant(tenantB, () => sources.activate(pending.id))).toBeNull();
    await runWithTenant(tenantB, () => sources.fail(pending.id, "declined"));
    await runWithTenant(tenantB, () => sources.createPending(source("VISA")));
    expect(await runWithTenant(tenantB, () => sources.isOlderThan(pending.id, 0))).toBe(false);
    expect((await runWithTenant(tenantA, () => sources.findById(pending.id)))?.status).toBe("pending");

    const active = await runWithTenant(tenantA, () => sources.activate(pending.id));
    expect(active?.status).toBe("active");
    expect((await runWithTenant(tenantB, () => sources.findActive()))?.brand).toBe("VISA");
    expect(await runWithTenant(tenantA, () => sources.activate(pending.id))).toBeNull();
  });

  it("findByReferenceAcrossTenants encuentra el cobro sin contexto de tenant", async () => {
    const charge = await runWithTenant(tenantA, () =>
      daos.wompiChargeDao.create(newCharge(subA, new Date("2026-10-01T00:00:00.000Z"))),
    );
    const found = await allowSystemScope(() =>
      daos.wompiChargeDao.findByReferenceAcrossTenants(charge.reference),
    );
    expect(found?.tenantId).toBe(tenantA);
  });
});
