import "reflect-metadata";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { allowSystemScope, runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import type { WompiPaymentService } from "../../../../src/app_platform/billing/services/wompi-payment.service.js";
import type { BillingGateway } from "../../../../src/app_platform/billing/services/gateways/billing-gateway.js";
import type { RegisterWompiPaymentSourceDto } from "../../../../src/app_platform/billing/dtos/register-wompi-payment-source.dto.js";
import type { WompiRenewalService } from "../../../../src/app_platform/billing/services/wompi-renewal.service.js";
import type { WompiWebhookService } from "../../../../src/app_platform/billing/services/wompi-webhook.service.js";
import { Subscription } from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import type { BillingNoticeService } from "../../../../src/app_platform/billing/services/billing-notice.service.js";
import {
  isValidEventChecksum,
  WompiRequestError,
  type WompiEvent,
} from "../../../../src/app_platform/billing/clients/wompi.client.js";
import { billingGatewayRegistry, wompiServices, type billingDaos } from "../../../support/billing-gateways.js";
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
  let payments: WompiPaymentService;
  let gateway: BillingGateway;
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

  const age = (table: "wompi_charges" | "wompi_payment_sources", tenantId: string) =>
    AppDataSource.query(
      `UPDATE ${table} SET fecha_creacion = fecha_creacion - interval '20 minutes' WHERE tenant_id = $1`,
      [tenantId],
    );

  const chargeRef = async (tenantId: string) =>
    (
      await AppDataSource.query<Array<{ reference: string }>>(
        `SELECT reference FROM wompi_charges WHERE tenant_id = $1 ORDER BY id DESC LIMIT 1`,
        [tenantId],
      )
    )[0].reference;

  const setSubscription = (tenantId: string, data: Partial<Subscription>) =>
    AppDataSource.getRepository(Subscription).update({ tenantId }, data);

  const current = (tenantId: string) =>
    runWithTenant(tenantId, async () => (await daos.subscriptionDao.findCurrent())!);

  const checkout = async (
    tenantId: string,
    planKey: "basico" | "crecimiento" = "crecimiento",
    interval: "month" | "year" = "month",
  ) => {
    const sub = await current(tenantId);
    return runWithTenant(tenantId, () => gateway.createPlanCheckout(sub, planKey, interval));
  };

  const amountOf = async (tenantId: string) => Number((await charges(tenantId)).at(-1)!.amount) * 100;

  // La respuesta de Wompi siempre trae la referencia que se le mandó.
  const answer = (status: string) =>
    wompiClientNetworkMock.createSourceTransaction.mockImplementation(
      (input: { reference: string; amountInCents: string }) =>
        Promise.resolve({
          ...transaction(status, Number(input.amountInCents)),
          reference: input.reference,
        }),
    );

  const lookup = (...statuses: string[]) =>
    wompiClientNetworkMock.findTransactionsByReference.mockImplementation((reference: string) =>
      Promise.resolve(statuses.map((status) => ({ ...transaction(status), reference }))),
    );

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
    ({ daos, renewal, webhook, payments } = wompiServices(AppDataSource, {
      notifyOwners,
    } as unknown as BillingNoticeService));
    gateway = billingGatewayRegistry(AppDataSource).forProvider("wompi");
  });

  beforeEach(() => {
    notifyOwners.mockClear();
    wompiClientNetworkMock.createSourceTransaction.mockReset();
    wompiClientNetworkMock.getPaymentSource.mockReset();
    wompiClientNetworkMock.createPaymentSource.mockReset();
    wompiClientNetworkMock.findTransactionsByReference.mockReset().mockResolvedValue([]);
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("Mastercard aprobada: cobra plan + IVA en centavos y avanza un mes", async () => {
    const { tenantId } = await coTenant();
    await addSource(tenantId, "MASTERCARD");
    answer("APPROVED");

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
    answer("APPROVED");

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
    answer("DECLINED");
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
    answer("PENDING");

    await renewAt(tenantId, start);
    expect((await charges(tenantId))[0].status).toBe("pending");

    await renewAt(tenantId, start);
    expect(wompiClientNetworkMock.findTransactionsByReference).not.toHaveBeenCalled();

    await age("wompi_charges", tenantId);
    lookup("APPROVED");
    await renewal.reconcileOpen(start);

    expect(wompiClientNetworkMock.createSourceTransaction).toHaveBeenCalledTimes(1);
    expect((await charges(tenantId))[0].status).toBe("approved");
    expect((await subscription(tenantId)).status).toBe("active");
  });

  const overdue = async (brand: "MASTERCARD" | "VISA" | null = null) => {
    const { tenantId, subscriptionId } = await coTenant();
    if (brand) await addSource(tenantId, brand);
    await renewAt(tenantId, new Date(periodEnd.getTime() + 60_000));
    return { tenantId, subscriptionId };
  };

  describe("resolución de cobros", () => {
    it("rechazado y luego aprobado con la misma referencia: acredita una sola vez", async () => {
      const { tenantId } = await overdue();
      const reference = await chargeRef(tenantId);

      await webhook.handle(signedEvent({ ...transaction("DECLINED"), reference }));
      expect((await charges(tenantId))[0].status).toBe("declined");

      const approved = signedEvent({ ...transaction("APPROVED"), reference });
      await webhook.handle(approved);
      await webhook.handle(approved);
      await webhook.handle(signedEvent({ ...transaction("DECLINED"), reference }));

      expect((await charges(tenantId))[0].status).toBe("approved");
      expect(await subscription(tenantId)).toMatchObject({
        status: "active",
        end: new Date("2027-01-01T12:00:00.000Z"),
      });
    });

    it("dos webhooks simultáneos acreditan un solo periodo", async () => {
      const { tenantId } = await overdue();
      const event = signedEvent({ ...transaction("APPROVED"), reference: await chargeRef(tenantId) });

      await Promise.all([webhook.handle(event), webhook.handle(event), webhook.handle(event)]);

      expect((await subscription(tenantId)).end.toISOString()).toBe("2027-01-01T12:00:00.000Z");
    });

    it("moneda distinta a la del cobro: no acredita", async () => {
      const { tenantId } = await overdue();
      const reference = await chargeRef(tenantId);

      await webhook.handle(
        signedEvent({ ...transaction("APPROVED"), currency: "USD", reference } as never),
      );

      expect((await charges(tenantId))[0].status).toBe("pending");
      expect((await subscription(tenantId)).status).toBe("past_due");
    });

    it("si falla la activación, el cobro no queda aprobado y el reintento sí acredita", async () => {
      const { tenantId } = await overdue();
      const event = signedEvent({ ...transaction("APPROVED"), reference: await chargeRef(tenantId) });
      const update = vi
        .spyOn(daos.subscriptionDao, "update")
        .mockRejectedValueOnce(new Error("base caída"));

      await expect(webhook.handle(event)).rejects.toThrow("base caída");
      update.mockRestore();
      expect((await charges(tenantId))[0].status).toBe("pending");

      await webhook.handle(event);
      expect((await subscription(tenantId)).status).toBe("active");
    });

    it("segundo pago de un periodo ya pagado: suma el siguiente y avisa", async () => {
      const { tenantId } = await overdue();
      const first = await chargeRef(tenantId);
      await webhook.handle(signedEvent({ ...transaction("DECLINED"), reference: first }));
      await renewAt(tenantId, new Date(periodEnd.getTime() + DAY));
      const second = await chargeRef(tenantId);
      expect(second).not.toBe(first);

      await webhook.handle(signedEvent({ ...transaction("APPROVED"), reference: second }));
      notifyOwners.mockClear();
      await webhook.handle(signedEvent({ ...transaction("APPROVED"), reference: first }));

      expect((await subscription(tenantId)).end.toISOString()).toBe("2027-02-01T12:00:00.000Z");
      expect(notifyOwners).toHaveBeenCalledTimes(1);
    });

    it("webhook perdido en un pago manual: la conciliación lo acredita", async () => {
      const { tenantId } = await overdue();
      await setSubscription(tenantId, { status: "canceled" });
      await age("wompi_charges", tenantId);
      lookup("DECLINED", "APPROVED");

      await renewal.reconcileOpen();

      expect((await charges(tenantId))[0].status).toBe("approved");
      expect((await subscription(tenantId)).status).toBe("active");
    });

    it("sin registro en Wompi: cierra el automático y conserva el enlace vigente", async () => {
      const auto = await coTenant();
      await addSource(auto.tenantId, "MASTERCARD");
      wompiClientNetworkMock.createSourceTransaction.mockRejectedValue(new Error("timeout"));
      const start = new Date(periodEnd.getTime() + 60_000);
      await expect(renewAt(auto.tenantId, start)).rejects.toThrow("timeout");
      const manual = await overdue();
      await age("wompi_charges", auto.tenantId);
      await age("wompi_charges", manual.tenantId);

      await renewal.reconcileOpen(start);
      expect((await charges(auto.tenantId))[0].status).toBe("error");
      expect((await charges(manual.tenantId))[0].status).toBe("pending");

      await renewal.reconcileOpen(new Date(periodEnd.getTime() + 60 * DAY));
      expect((await charges(manual.tenantId))[0].status).toBe("expired");
    });

    it("un automático cerrado sin respuesta que sí se aprobó no se cobra otra vez", async () => {
      const { tenantId } = await coTenant();
      await addSource(tenantId, "MASTERCARD");
      wompiClientNetworkMock.createSourceTransaction.mockRejectedValue(new Error("timeout"));
      const start = new Date(periodEnd.getTime() + 60_000);
      await expect(renewAt(tenantId, start)).rejects.toThrow("timeout");
      await age("wompi_charges", tenantId);
      await renewal.reconcileOpen(start);
      wompiClientNetworkMock.createSourceTransaction.mockClear();
      lookup("APPROVED");

      await renewAt(tenantId, new Date(periodEnd.getTime() + 1.5 * DAY));

      expect(wompiClientNetworkMock.createSourceTransaction).not.toHaveBeenCalled();
      expect((await charges(tenantId)).map((c) => c.status)).toEqual(["approved"]);
      expect((await subscription(tenantId)).status).toBe("active");
    });

    it("si no puede consultar los intentos previos, no cobra", async () => {
      const { tenantId } = await coTenant();
      await addSource(tenantId, "MASTERCARD");
      answer("DECLINED");
      await renewAt(tenantId, new Date(periodEnd.getTime() + 60_000));
      wompiClientNetworkMock.createSourceTransaction.mockClear();
      wompiClientNetworkMock.findTransactionsByReference.mockRejectedValue(new Error("caída"));

      await expect(renewAt(tenantId, new Date(periodEnd.getTime() + 1.5 * DAY))).rejects.toThrow("caída");

      expect(wompiClientNetworkMock.createSourceTransaction).not.toHaveBeenCalled();
    });
  });

  describe("elegir plan", () => {
    it("doble clic simultáneo: un solo cobro", async () => {
      const { tenantId } = await coTenant();
      await addSource(tenantId, "MASTERCARD");
      await setSubscription(tenantId, { status: "canceled" });
      answer("APPROVED");

      await Promise.all([checkout(tenantId), checkout(tenantId), checkout(tenantId)]);

      expect(wompiClientNetworkMock.createSourceTransaction).toHaveBeenCalledTimes(1);
      expect(await charges(tenantId)).toHaveLength(1);
    });

    it("vencido: el plan cambia solo cuando Wompi aprueba", async () => {
      const { tenantId } = await overdue();
      const before = (await current(tenantId)).planId;

      const { url, applyPlan } = await checkout(tenantId);
      expect(applyPlan).toBe(false);
      expect((await current(tenantId)).planId).toBe(before);
      expect((await charges(tenantId)).map((c) => c.status)).toEqual(["expired", "pending"]);
      expect(url).toContain(await chargeRef(tenantId));
      expect((await checkout(tenantId)).url).toBe(url);

      await webhook.handle(
        signedEvent({
          ...transaction("APPROVED", await amountOf(tenantId)),
          reference: await chargeRef(tenantId),
        }),
      );
      const after = await current(tenantId);
      expect(after.plan!.key).toBe("crecimiento");
      expect(after.status).toBe("active");
    });

    it("con un pago en proceso no abre otro cobro", async () => {
      const { tenantId } = await overdue();
      lookup("PENDING");

      await expect(checkout(tenantId)).rejects.toMatchObject({ status: 409 });
      expect(await charges(tenantId)).toHaveLength(1);
    });

    it("tarjeta rechazada al elegir plan: abre un enlace de pago nuevo", async () => {
      const { tenantId } = await coTenant();
      await addSource(tenantId, "MASTERCARD");
      await setSubscription(tenantId, { status: "canceled" });
      answer("DECLINED");

      const { url } = await checkout(tenantId);

      expect((await charges(tenantId)).map((c) => `${c.channel}:${c.status}`)).toEqual([
        "auto:declined",
        "checkout:pending",
      ]);
      expect(url).toContain(await chargeRef(tenantId));
    });

    it("en prueba se programa: no cobra hoy y la renovación cobra y aplica el plan nuevo", async () => {
      const { tenantId } = await coTenant();
      await addSource(tenantId, "MASTERCARD");
      const { url, applyPlan } = await checkout(tenantId);
      expect(applyPlan).toBe(false);
      expect(url).toContain("plan=scheduled");
      expect(await charges(tenantId)).toEqual([]);
      expect((await current(tenantId)).plan!.key).toBe("basico");

      answer("APPROVED");
      await renewAt(tenantId, new Date(periodEnd.getTime() + 60_000));

      const after = await current(tenantId);
      expect(after.plan!.key).toBe("crecimiento");
      expect(after.pendingPlanId).toBeNull();
    });

    it("volver a elegir el plan vigente borra el cambio programado", async () => {
      const { tenantId } = await coTenant();
      await checkout(tenantId);
      expect((await current(tenantId)).pendingPlan!.key).toBe("crecimiento");
      await checkout(tenantId, "basico");
      expect((await current(tenantId)).pendingPlanId).toBeNull();
    });
  });

  describe("tarjeta con 3DS", () => {
    const dto = (type: "CARD" | "NEQUI" = "CARD"): RegisterWompiPaymentSourceDto => ({
      type,
      token: "tok_test",
      acceptanceToken: "acc",
      acceptPersonalAuth: "auth",
      cardHolder: "Persona Prueba",
      browserInfo: {
        colorDepth: "24",
        screenHeight: "900",
        screenWidth: "1440",
        language: "es-CO",
        userAgent: "test",
        timezone: "300",
      },
      brand: "MASTERCARD",
      lastFour: "0446",
    });
    const wompiSource = (status: string, step?: string) => ({
      id: Number(`${String(stamp).slice(-8)}${++seq}`),
      status,
      extra: step
        ? {
            three_ds_auth: {
              current_step: step,
              current_step_status: "PENDING",
              three_ds_method_data: "&lt;form&gt;",
            },
          }
        : {},
    });
    const register = (tenantId: string, answered: object) => {
      wompiClientNetworkMock.createPaymentSource.mockResolvedValue(answered);
      return runWithTenant(tenantId, () => payments.registerSource(dto(), "dueno@test.local"));
    };
    const poll = async (tenantId: string) => {
      const [{ id }] = await AppDataSource.query<Array<{ id: string }>>(
        `SELECT id::text FROM wompi_payment_sources WHERE tenant_id = $1 ORDER BY id DESC LIMIT 1`,
        [tenantId],
      );
      return runWithTenant(tenantId, () => payments.sourceAttempt(id));
    };

    it("desafío: queda pendiente con su HTML, la tarjeta anterior sigue y al aprobar la reemplaza", async () => {
      const { tenantId } = await coTenant();
      await addSource(tenantId, "VISA");

      const created = await register(tenantId, wompiSource("PENDING", "CHALLENGE"));
      expect(created).toMatchObject({
        status: "pending",
        challenge: { step: "CHALLENGE", html: "&lt;form&gt;" },
      });
      expect(wompiClientNetworkMock.createPaymentSource).toHaveBeenCalledWith(
        expect.objectContaining({
          threeDs: expect.objectContaining({ fullName: "Persona Prueba" }),
        }),
      );
      const active = () =>
        runWithTenant(tenantId, async () => (await daos.wompiPaymentSourceDao.findActive())?.brand);
      expect(await active()).toBe("VISA");

      wompiClientNetworkMock.getPaymentSource.mockResolvedValue(wompiSource("AVAILABLE"));
      expect(await poll(tenantId)).toMatchObject({ status: "active", challenge: null });
      expect(await active()).toBe("MASTERCARD");
    });

    it("autenticada sin desafío queda activa de una vez y se cobra después sin la persona", async () => {
      const { tenantId } = await coTenant();
      expect(await register(tenantId, wompiSource("AVAILABLE"))).toMatchObject({ status: "active" });
      answer("APPROVED");

      await renewAt(tenantId, new Date(periodEnd.getTime() + 60_000));

      expect(wompiClientNetworkMock.createPaymentSource).toHaveBeenCalledTimes(1);
      expect((await charges(tenantId))[0]).toMatchObject({ channel: "auto", status: "approved" });
    });

    it.each([
      ["DECLINED", "SUPPORTED_VERSION", "not_supported"],
      ["ERROR", "AUTHENTICATION", "authentication_error"],
      ["DECLINED", "CHALLENGE", "declined"],
    ])("%s en %s termina en %s", async (status, step, reason) => {
      const { tenantId } = await coTenant();
      await register(tenantId, wompiSource("PENDING", "BROWSER_INFO"));
      wompiClientNetworkMock.getPaymentSource.mockResolvedValue(wompiSource(status, step));

      expect(await poll(tenantId)).toMatchObject({ status: "failed", failureReason: reason });
    });

    it("desafío abandonado: la conciliación lo cierra como vencido", async () => {
      const { tenantId } = await coTenant();
      await register(tenantId, wompiSource("PENDING", "CHALLENGE"));
      await age("wompi_payment_sources", tenantId);
      wompiClientNetworkMock.getPaymentSource.mockResolvedValue(wompiSource("PENDING", "CHALLENGE"));

      await renewal.reconcileOpen();

      expect(await poll(tenantId)).toMatchObject({ status: "failed", failureReason: "expired" });
    });

    it("una falla pasajera de Wompi no termina la verificación", async () => {
      const { tenantId } = await coTenant();
      await register(tenantId, wompiSource("PENDING", "CHALLENGE"));
      wompiClientNetworkMock.getPaymentSource.mockRejectedValue(new Error("timeout"));

      expect(await poll(tenantId)).toMatchObject({ status: "pending", challenge: null });
    });

    it("Wompi rechaza el alta (422): error claro y ninguna fila", async () => {
      const { tenantId } = await coTenant();
      wompiClientNetworkMock.createPaymentSource.mockRejectedValue(
        new WompiRequestError(422, "/payment_sources", "INPUT_VALIDATION_ERROR"),
      );

      await expect(
        runWithTenant(tenantId, () => payments.registerSource(dto(), "dueno@test.local")),
      ).rejects.toMatchObject({ status: 422 });
      expect(await runWithTenant(tenantId, () => daos.wompiPaymentSourceDao.findAll())).toEqual([]);
    });

    it("con un periodo vencido, la tarjeta nueva cierra el enlace y paga", async () => {
      const { tenantId } = await overdue();
      answer("APPROVED");

      await register(tenantId, wompiSource("AVAILABLE"));

      expect((await charges(tenantId)).map((c) => `${c.channel}:${c.status}`)).toEqual([
        "checkout:expired",
        "auto:approved",
      ]);
      expect((await subscription(tenantId)).status).toBe("active");
    });

    it("con el enlace pagándose, la tarjeta nueva no cobra", async () => {
      const { tenantId } = await overdue();
      lookup("PENDING");

      await register(tenantId, wompiSource("AVAILABLE"));

      expect(wompiClientNetworkMock.createSourceTransaction).not.toHaveBeenCalled();
      expect(await charges(tenantId)).toHaveLength(1);
    });

    it("entrega la llave de cifrado junto con los términos: el navegador no puede pedirla", async () => {
      const { tenantId } = await coTenant();
      const acceptance = await runWithTenant(tenantId, () => payments.acceptance());
      expect(acceptance).toMatchObject({
        tokenizationKey: "llave-de-cifrado",
        acceptanceToken: "acc_test",
        apiUrl: expect.stringContaining("wompi.co"),
      });
      expect(JSON.stringify(acceptance)).not.toContain("prv_");
    });

    it("el intento de otro taller no existe", async () => {
      const a = await coTenant();
      const b = await coTenant();
      await register(a.tenantId, wompiSource("PENDING", "CHALLENGE"));
      const [{ id }] = await AppDataSource.query<Array<{ id: string }>>(
        `SELECT id::text FROM wompi_payment_sources WHERE tenant_id = $1`,
        [a.tenantId],
      );

      expect(await runWithTenant(b.tenantId, () => payments.sourceAttempt(id))).toBeNull();
      expect(wompiClientNetworkMock.getPaymentSource).not.toHaveBeenCalled();
    });
  });

  describe("cancelar y reabrir pago", () => {
    it("cancelar: conserva el periodo, al vencer termina sin cobrar y no toca a otro taller", async () => {
      const a = await coTenant();
      const b = await coTenant();
      await addSource(a.tenantId, "MASTERCARD");
      await runWithTenant(a.tenantId, () => payments.cancelRenewal());
      expect(await current(a.tenantId)).toMatchObject({ status: "trialing", cancelAtPeriodEnd: true });
      expect((await current(b.tenantId)).cancelAtPeriodEnd).toBe(false);

      await renewAt(a.tenantId, new Date(periodEnd.getTime() + 60_000));

      expect(await charges(a.tenantId)).toEqual([]);
      expect((await subscription(a.tenantId)).status).toBe("canceled");
    });

    it("reanudar: vuelve a renovarse; sin cancelación previa responde 409", async () => {
      const { tenantId } = await coTenant();
      await runWithTenant(tenantId, async () => {
        await expect(payments.resumeRenewal()).rejects.toMatchObject({ status: 409 });
        await payments.cancelRenewal();
        await payments.resumeRenewal();
      });
      expect((await current(tenantId)).cancelAtPeriodEnd).toBe(false);
    });

    it("cancelar vencido cierra el enlace; con pago en proceso responde 409", async () => {
      const { tenantId } = await overdue();
      lookup("PENDING");
      await expect(runWithTenant(tenantId, () => payments.cancelRenewal())).rejects.toMatchObject({
        status: 409,
      });
      lookup();
      await runWithTenant(tenantId, () => payments.cancelRenewal());

      expect((await charges(tenantId))[0].status).toBe("expired");
      expect((await subscription(tenantId)).status).toBe("canceled");
    });

    it("tras un rechazo, pagar de nuevo usa una referencia nueva", async () => {
      const { tenantId } = await overdue();
      const first = await chargeRef(tenantId);
      await webhook.handle(signedEvent({ ...transaction("DECLINED"), reference: first }));
      expect(await runWithTenant(tenantId, () => payments.pendingPayment())).toBeNull();

      const reopened = await runWithTenant(tenantId, () => payments.reopenPayment());

      const url = new URL(reopened!.checkoutUrl);
      expect(url.searchParams.get("reference")).not.toBe(first);
      expect(url.searchParams.get("expiration-time")).toBeTruthy();
    });
  });
});
