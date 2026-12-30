import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { logger } from "../../../../src/core/logging/logger.js";
import { BillingAccount } from "../../../../src/app_platform/billing/entities/billing-account.entity.js";
import { BillingCharge } from "../../../../src/app_platform/billing/entities/billing-charge.entity.js";
import { BillingInbox } from "../../../../src/app_platform/billing/entities/billing-inbox.entity.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { Plan } from "../../../../src/app_platform/billing/entities/plan.entity.js";
import { Subscription } from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import { WhatsappMessagePackage } from "../../../../src/messaging/whatsapp/entities/whatsapp-message-package.entity.js";
import { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { BillingChargeDao } from "../../../../src/app_platform/billing/daos/billing-charge.dao.js";
import { BillingInboxDao } from "../../../../src/app_platform/billing/daos/billing-inbox.dao.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { PlanDao } from "../../../../src/app_platform/billing/daos/plan.dao.js";
import { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import { WhatsappMessagePackageDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-message-package.dao.js";
import { ChargeResultService } from "../../../../src/app_platform/billing/services/charge-result.service.js";
import {
  NoopChargeAppliedHook,
  type ChargeAppliedHook,
} from "../../../../src/app_platform/billing/services/charge-applied.hook.js";
import type { BillingNoticeService } from "../../../../src/app_platform/billing/services/billing-notice.service.js";
import { PaymentResultsHandler } from "../../../../src/app_platform/billing/services/payment-results.handler.js";
import type { InboundMessage } from "../../../../src/app_platform/billing/messaging/messaging.types.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";

const base = Date.now();
let next = 0;
const repo = <T extends object>(entity: new () => T) => AppDataSource.getRepository(entity);

beforeAll(async () => {
  await AppDataSource.initialize();
});

afterAll(async () => {
  await AppDataSource.destroy();
});

const silentNotices = { notifyOwners: async () => undefined } as unknown as BillingNoticeService;

function handler(
  hook: ChargeAppliedHook = new NoopChargeAppliedHook(),
  notices: BillingNoticeService = silentNotices,
): PaymentResultsHandler {
  const accounts = new BillingAccountDao(repo(BillingAccount));
  const subscriptions = new SubscriptionDao(repo(Subscription));
  return new PaymentResultsHandler(
    new BillingInboxDao(repo(BillingInbox)),
    new BillingOutboxDao(repo(BillingOutbox)),
    accounts,
    subscriptions,
    new PlanDao(repo(Plan)),
    repo(Tenant),
    new ChargeResultService(
      accounts,
      new BillingChargeDao(repo(BillingCharge)),
      subscriptions,
      new WhatsappMessagePackageDao(repo(WhatsappMessagePackage)),
      hook,
    ),
    notices,
  );
}

interface Workshop {
  id: string;
  publicId: string;
  customerId: string;
}

/** Taller con suscripción y, salvo que se pida lo contrario, cliente ya registrado en pagos. */
async function workshop(account: Partial<BillingAccount> = {}): Promise<Workshop> {
  const id = `${base}${next++}`;
  await ensureFixtureTenant(AppDataSource.manager, id);
  const { publicId } = await repo(Tenant).findOneByOrFail({ id });
  const customerId = randomUUID();
  await repo(BillingAccount).insert({ tenantId: id, customerId, ...account });
  await repo(Subscription).insert({ tenantId: id });
  return { id, publicId, customerId };
}

const message = (
  type: string,
  data: Record<string, unknown>,
  occurredAt = "2026-06-01T10:00:00.000Z",
): InboundMessage => ({ version: 1, messageId: randomUUID(), type, occurredAt, data });

const chargeData = (customerId: string, extra: Record<string, unknown> = {}) => {
  const itemCode = (extra["itemCode"] as string | undefined) ?? "extra-user";
  const quantity = (extra["quantity"] as string | undefined) ?? "1";
  return {
    chargeId: randomUUID(),
    customerId,
    subscriptionId: null,
    chargeType: "one_off",
    amount: "23800.00",
    currency: "COP",
    taxRate: "19.00",
    status: "approved",
    checkoutUrl: null,
    expiresAt: null,
    periodStartsAt: null,
    periodEndsAt: null,
    ...extra,
    itemCode,
    lines: [
      {
        itemCode,
        description: "Artículo",
        quantity,
        unitPrice: "20000.00",
        taxCode: "01",
        taxRate: "19.00",
        unitMeasureCode: "94",
        totalIncludesTax: false,
      },
    ],
  };
};

const statusData = (customerId: string, extra: Record<string, unknown> = {}) => ({
  subscriptionId: randomUUID(),
  customerId,
  planCode: "crecimiento-year",
  status: "active",
  periodEndsAt: "2027-01-28T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  ...extra,
});

const subscriptionOf = (tenantId: string) => repo(Subscription).findOneByOrFail({ tenantId });
const accountOf = (tenantId: string) => repo(BillingAccount).findOneByOrFail({ tenantId });
const chargesOf = (tenantId: string) => repo(BillingCharge).findBy({ tenantId });
const packagesOf = (tenantId: string) => repo(WhatsappMessagePackage).findBy({ tenantId });
const outboxOf = (tenantId: string) =>
  repo(BillingOutbox).find({ where: { tenantId }, order: { id: "ASC" } });

async function sentRequest(tenantId: string, type: string): Promise<BillingOutbox> {
  return repo(BillingOutbox).save(
    repo(BillingOutbox).create({
      tenantId,
      messageId: randomUUID(),
      target: "payments",
      type,
      idempotencyKey: `${type}:${randomUUID()}`,
      payload: {},
      requestHash: "a".repeat(64),
    }),
  );
}

const customerRegistered = (requestId: string, publicId: string, customerId: string) =>
  message("request.registered", {
    requestId,
    repeated: false,
    resourceType: "customer",
    resource: { id: customerId, references: { repairops: publicId } },
  });

describe("PaymentResultsHandler: cobros", () => {
  it("charge.approved repetido con otro message_id suma los extras una sola vez", async () => {
    const a = await workshop();
    const data = chargeData(a.customerId, { quantity: "3" });
    const applied = vi.fn();
    const subject = handler({ onApplied: applied });

    await subject.handle(message("charge.approved", data));
    await subject.handle(message("charge.approved", data));

    expect(await subscriptionOf(a.id)).toMatchObject({ extraUsers: 3, extraBranches: 0 });
    const [charge] = await chargesOf(a.id);
    expect(charge).toMatchObject({ status: "approved", quantity: 3, amount: "23800.00" });
    expect(charge.appliedAt).toBeInstanceOf(Date);
    expect(applied).toHaveBeenCalledTimes(1);
  });

  it("dos entregas simultáneas del mismo cobro acreditan una sola vez", async () => {
    const a = await workshop();
    const data = chargeData(a.customerId, { itemCode: "extra-branch", quantity: "2" });

    await Promise.all(
      Array.from({ length: 4 }, () => handler().handle(message("charge.approved", data))),
    );

    expect(await subscriptionOf(a.id)).toMatchObject({ extraBranches: 2 });
  });

  it("el mismo message_id dos veces no hace nada", async () => {
    const a = await workshop();
    const first = message("charge.approved", chargeData(a.customerId));
    await handler().handle(first);

    await handler().handle({ ...first, data: chargeData(a.customerId) });

    expect(await chargesOf(a.id)).toHaveLength(1);
    expect(await subscriptionOf(a.id)).toMatchObject({ extraUsers: 1 });
  });

  it("whatsapp-1000 con quantity 2 da 2000 mensajes", async () => {
    const a = await workshop();
    const data = chargeData(a.customerId, { itemCode: "whatsapp-1000", quantity: "2" });

    await handler().handle(message("charge.approved", data));

    expect(await packagesOf(a.id)).toMatchObject([
      { chargeId: data.chargeId, messagesGranted: 2000, amountPaid: "23800.00" },
    ]);
  });

  it.each(["0", "-1", "1.5", "tres", "", "1001"])(
    "con quantity %j no aplica nada y lanza",
    async (quantity) => {
      const a = await workshop();
      const logged = vi.spyOn(logger, "error");
      const event = message("charge.approved", chargeData(a.customerId, { quantity }));

      await expect(handler().handle(event)).rejects.toThrow("lines[0].quantity");

      expect(await chargesOf(a.id)).toEqual([]);
      expect(await repo(BillingInbox).countBy({ messageId: event.messageId })).toBe(0);
      expect(logged).toHaveBeenCalled();
      logged.mockRestore();
    },
  );

  it("con quantity 1000 aplica", async () => {
    const a = await workshop();
    await handler().handle(
      message("charge.approved", chargeData(a.customerId, { quantity: "1000" })),
    );
    expect(await subscriptionOf(a.id)).toMatchObject({ extraUsers: 1000 });
  });

  it("una renovación adelanta el periodo y un cobro viejo no lo retrocede", async () => {
    const a = await workshop();
    const paid = (from: string, to: string) =>
      message(
        "charge.approved",
        chargeData(a.customerId, {
          chargeType: "subscription",
          itemCode: "basico-month",
          periodStartsAt: from,
          periodEndsAt: to,
        }),
      );
    const june = ["2026-06-01T00:00:00.000Z", "2026-07-01T00:00:00.000Z"] as const;
    const july = ["2026-07-01T00:00:00.000Z", "2026-08-01T00:00:00.000Z"] as const;
    const period = async () => {
      const { currentPeriodStart, currentPeriodEnd } = await subscriptionOf(a.id);
      return [currentPeriodStart?.toISOString(), currentPeriodEnd?.toISOString()];
    };

    await handler().handle(paid(...june));
    expect(await period()).toEqual([...june]);
    await handler().handle(paid(...july));
    expect(await period()).toEqual([...july]);
    await handler().handle(paid(...june));
    expect(await period()).toEqual([...july]);
  });

  it("payment_required sin checkoutUrl es inválido", async () => {
    const a = await workshop();
    const data = chargeData(a.customerId, { status: "pending" });
    await expect(handler().handle(message("charge.payment_required", data))).rejects.toThrow(
      "checkoutUrl",
    );
    expect(await chargesOf(a.id)).toEqual([]);
  });

  it("un unitPrice que no es dinero es inválido", async () => {
    const a = await workshop();
    const data = chargeData(a.customerId);
    const lines = [{ ...data.lines[0], unitPrice: "mucho" }];
    await expect(handler().handle(message("charge.approved", { ...data, lines }))).rejects.toThrow(
      "lines[0].unitPrice",
    );
    expect(await chargesOf(a.id)).toEqual([]);
  });

  it("si falla la factura no queda nada aplicado", async () => {
    const a = await workshop();
    const failing: ChargeAppliedHook = {
      onApplied: async () => {
        throw new Error("falla la factura");
      },
    };
    const event = message("charge.approved", chargeData(a.customerId));

    await expect(handler(failing).handle(event)).rejects.toThrow("falla la factura");

    expect(await chargesOf(a.id)).toEqual([]);
    expect(await subscriptionOf(a.id)).toMatchObject({ extraUsers: 0 });
  });

  it("payment_required guarda el enlace y el fallo de ese cobro lo borra", async () => {
    const a = await workshop();
    const data = chargeData(a.customerId, {
      status: "pending",
      checkoutUrl: "https://pagos.example.com/c/1",
      expiresAt: "2026-06-02T00:00:00.000Z",
    });
    await handler().handle(message("charge.payment_required", data));
    expect(await accountOf(a.id)).toMatchObject({
      checkoutUrl: data.checkoutUrl,
      checkoutExpiresAt: new Date("2026-06-02T00:00:00.000Z"),
    });

    const other = chargeData(a.customerId, { status: "declined", checkoutUrl: null });
    await handler().handle(message("charge.failed", other));
    expect((await accountOf(a.id)).checkoutUrl).toBe(data.checkoutUrl);

    await handler().handle(
      message("charge.expired", { ...data, status: "expired" }, "2026-06-02T00:00:00.000Z"),
    );
    expect(await accountOf(a.id)).toMatchObject({ checkoutUrl: null, checkoutExpiresAt: null });
  });

  it("un resultado atrasado no retrocede un cobro aprobado", async () => {
    const a = await workshop();
    const data = chargeData(a.customerId);
    await handler().handle(message("charge.approved", data));

    await handler().handle(
      message(
        "charge.payment_required",
        { ...data, status: "pending", checkoutUrl: "https://pagos.example.com/c/2" },
        "2026-06-03T00:00:00.000Z",
      ),
    );

    expect((await chargesOf(a.id))[0].status).toBe("approved");
    expect((await accountOf(a.id)).checkoutUrl).toBeNull();
  });

  it("customerId ajeno se descarta", async () => {
    const warned = vi.spyOn(logger, "warn");
    const data = chargeData(randomUUID());
    const event = message("charge.approved", data);

    await handler().handle(event);
    const occurredAt = "2031-01-01T00:00:00.000Z";
    const status = message("subscription.status", statusData(randomUUID()), occurredAt);
    await handler().handle(status);

    expect(await repo(Subscription).countBy({ statusVersion: new Date(occurredAt) })).toBe(0);
    expect(warned).toHaveBeenCalledWith(expect.any(String), {
      messageId: status.messageId,
      type: "subscription.status",
    });

    expect(await repo(BillingCharge).countBy({ chargeId: data.chargeId })).toBe(0);
    expect(warned).toHaveBeenCalledWith(expect.any(String), {
      messageId: event.messageId,
      type: "charge.approved",
    });
    warned.mockRestore();
  });

  it("el resultado de un taller no toca los datos de otro", async () => {
    const a = await workshop();
    const b = await workshop();
    const data = chargeData(a.customerId, { itemCode: "whatsapp-500" });

    await handler().handle(message("charge.approved", data));
    await handler().handle(message("charge.approved", chargeData(a.customerId)));

    expect(await subscriptionOf(b.id)).toMatchObject({ extraUsers: 0 });
    expect(await chargesOf(b.id)).toEqual([]);
    expect(await packagesOf(b.id)).toEqual([]);
    const errors = vi.spyOn(logger, "error");
    const crossed = message("charge.approved", { ...data, customerId: b.customerId });
    await handler().handle(crossed);

    expect(errors).toHaveBeenCalledWith(expect.any(String), {
      messageId: crossed.messageId,
      type: "charge.approved",
      chargeId: data.chargeId,
    });
    expect(await repo(BillingInbox).countBy({ messageId: crossed.messageId })).toBe(1);
    errors.mockRestore();
    expect((await chargesOf(a.id)).map((charge) => charge.chargeId)).toContain(data.chargeId);
    expect(await packagesOf(b.id)).toEqual([]);
  });
});

describe("PaymentResultsHandler: suscripción", () => {
  it("aplica estado, plan, intervalo y periodo", async () => {
    const a = await workshop();
    await handler().handle(
      message(
        "subscription.status",
        statusData(a.customerId, { status: "in_grace", cancelAtPeriodEnd: true }),
      ),
    );

    const plan = await repo(Plan).findOneByOrFail({ key: "crecimiento" });
    expect(await subscriptionOf(a.id)).toMatchObject({
      status: "past_due",
      planId: plan.id,
      billingInterval: "year",
      currentPeriodEnd: new Date("2027-01-28T00:00:00.000Z"),
      cancelAtPeriodEnd: true,
      statusVersion: new Date("2026-06-01T10:00:00.000Z"),
    });
  });

  it("subscription.status viejo no pisa uno nuevo", async () => {
    const a = await workshop();
    const subscriptionId = randomUUID();
    await handler().handle(
      message(
        "subscription.status",
        statusData(a.customerId, { subscriptionId }),
        "2026-06-02T00:00:00.000Z",
      ),
    );

    await handler().handle(
      message(
        "subscription.status",
        statusData(a.customerId, {
          subscriptionId,
          status: "expired",
          planCode: "basico-month",
        }),
        "2026-06-01T00:00:00.000Z",
      ),
    );

    expect(await subscriptionOf(a.id)).toMatchObject({
      status: "active",
      billingInterval: "year",
      statusVersion: new Date("2026-06-02T00:00:00.000Z"),
    });
  });

  it("fija la suscripción de la cuenta y descarta el estado de otra", async () => {
    const a = await workshop();
    const subscriptionId = randomUUID();
    await handler().handle(
      message("subscription.status", statusData(a.customerId, { subscriptionId })),
    );
    expect((await accountOf(a.id)).subscriptionId).toBe(subscriptionId);

    const warned = vi.spyOn(logger, "warn");
    await handler().handle(
      message(
        "subscription.status",
        statusData(a.customerId, { status: "expired" }),
        "2026-06-05T00:00:00.000Z",
      ),
    );

    expect((await accountOf(a.id)).subscriptionId).toBe(subscriptionId);
    expect((await subscriptionOf(a.id)).status).toBe("active");
    expect(warned).toHaveBeenCalled();
    warned.mockRestore();
  });

  it("un planCode desconocido lanza sin aplicar", async () => {
    const a = await workshop();
    const event = message(
      "subscription.status",
      statusData(a.customerId, { planCode: "oro-month" }),
    );
    await expect(handler().handle(event)).rejects.toThrow("planCode");
    expect((await subscriptionOf(a.id)).statusVersion).toBeNull();
  });
});

const subscriptionRegistered = (
  requestId: string,
  customerId: string,
  subscriptionId: string,
  planCode: string | null,
  occurredAt?: string,
) =>
  message(
    "request.registered",
    {
      requestId,
      repeated: false,
      resourceType: "subscription",
      resource: {
        id: subscriptionId,
        customerId,
        pendingChange: planCode
          ? { planCode, price: "100000.00", appliesAt: "2027-01-28T00:00:00.000Z" }
          : null,
      },
    },
    occurredAt,
  );

/** Taller con `crecimiento-year` vigente y su suscripción en pagos. */
async function subscribed(): Promise<Workshop & { subscriptionId: string }> {
  const a = await workshop();
  const subscriptionId = randomUUID();
  await handler().handle(
    message("subscription.status", statusData(a.customerId, { subscriptionId })),
  );
  return { ...a, subscriptionId };
}

async function changePlan(
  a: Workshop & { subscriptionId: string },
  planCode: string | null,
  occurredAt = "2026-06-02T10:00:00.000Z",
): Promise<void> {
  const request = await sentRequest(a.id, "subscription.change_plan");
  await handler().handle(
    subscriptionRegistered(request.messageId, a.customerId, a.subscriptionId, planCode, occurredAt),
  );
}

const pendingOf = async (tenantId: string) => (await accountOf(tenantId)).pendingChangePlanCode;

describe("PaymentResultsHandler: cambio de plan programado", () => {
  it("guarda el pendingChange de su taller y no toca otro", async () => {
    const a = await subscribed();
    const b = await subscribed();

    await changePlan(a, "cadena-month");

    expect(await pendingOf(a.id)).toBe("cadena-month");
    expect(await pendingOf(b.id)).toBeNull();
  });

  it.each([
    ["el plan nuevo", { planCode: "cadena-month" }],
    ["la cancelación", { status: "canceled" }],
  ])("subscription.status con %s lo limpia", async (_name, extra) => {
    const a = await subscribed();
    await changePlan(a, "cadena-month");

    await handler().handle(
      message(
        "subscription.status",
        statusData(a.customerId, { subscriptionId: a.subscriptionId, ...extra }),
        "2026-06-03T00:00:00.000Z",
      ),
    );

    expect(await pendingOf(a.id)).toBeNull();
  });

  it("subscription.status que sigue con el plan vigente lo conserva", async () => {
    const a = await subscribed();
    await changePlan(a, "cadena-month");

    await handler().handle(
      message(
        "subscription.status",
        statusData(a.customerId, { subscriptionId: a.subscriptionId }),
        "2026-06-03T00:00:00.000Z",
      ),
    );

    expect(await pendingOf(a.id)).toBe("cadena-month");
  });

  it.each([
    ["un cambio inmediato", null],
    ["volver al plan vigente", "crecimiento-year"],
  ])("%s reemplaza al programado", async (_name, planCode) => {
    const a = await subscribed();
    await changePlan(a, "cadena-month");

    await changePlan(a, planCode, "2026-06-03T00:00:00.000Z");

    expect(await pendingOf(a.id)).toBeNull();
  });

  it("una respuesta más vieja o de un plan ya aplicado no lo cambia", async () => {
    const a = await subscribed();
    await changePlan(a, "cadena-month", "2026-06-04T00:00:00.000Z");

    await changePlan(a, "basico-month", "2026-06-03T00:00:00.000Z");
    expect(await pendingOf(a.id)).toBe("cadena-month");

    await handler().handle(
      message(
        "subscription.status",
        statusData(a.customerId, {
          subscriptionId: a.subscriptionId,
          planCode: "cadena-month",
        }),
        "2026-06-05T00:00:00.000Z",
      ),
    );
    await changePlan(a, "cadena-month", "2026-06-06T00:00:00.000Z");

    expect(await pendingOf(a.id)).toBeNull();
  });

  it("la respuesta a otra solicitud no cambia la suscripción de la cuenta", async () => {
    const a = await subscribed();
    const request = await sentRequest(a.id, "subscription.cancel");

    await handler().handle(
      subscriptionRegistered(request.messageId, a.customerId, randomUUID(), "cadena-month"),
    );

    expect((await accountOf(a.id)).subscriptionId).toBe(a.subscriptionId);
    expect(await pendingOf(a.id)).toBeNull();
  });
});

describe("PaymentResultsHandler: solicitudes", () => {
  it("request.registered de customer encola el subscription.create pendiente", async () => {
    const trialEndsAt = new Date(Date.now() + 86_400_000);
    const a = await workshop({
      customerId: null,
      pendingPlanCode: "basico-month",
      pendingTrialEndsAt: trialEndsAt,
    });
    const b = await workshop({ customerId: null, pendingPlanCode: "cadena-year" });
    const request = await sentRequest(a.id, "customer.create");
    const customerId = randomUUID();

    await handler().handle(customerRegistered(request.messageId, a.publicId, customerId));
    await handler().handle(customerRegistered(request.messageId, a.publicId, customerId));

    expect(await accountOf(a.id)).toMatchObject({
      customerId,
      pendingPlanCode: null,
      pendingTrialEndsAt: null,
    });
    const [resolved, queued, ...rest] = await outboxOf(a.id);
    expect(rest).toEqual([]);
    expect(resolved).toMatchObject({ status: "sent", lastError: null });
    expect(resolved.resolvedAt).toBeInstanceOf(Date);
    expect(queued).toMatchObject({ target: "payments", type: "subscription.create" });
    expect(queued.idempotencyKey).toMatch(new RegExp(`^subscription:${a.publicId}:[0-9a-f-]{36}$`));
    expect(queued.payload).toEqual({
      customerId,
      planCode: "basico-month",
      trialEndsAt: trialEndsAt.toISOString(),
    });
    expect(await outboxOf(b.id)).toEqual([]);
    expect((await accountOf(b.id)).pendingPlanCode).toBe("cadena-year");
  });

  it("sin cuenta previa la crea, y omite una prueba ya vencida", async () => {
    const id = `${base}${next++}`;
    await ensureFixtureTenant(AppDataSource.manager, id);
    const { publicId } = await repo(Tenant).findOneByOrFail({ id });
    const customerId = randomUUID();
    await handler().handle(customerRegistered(randomUUID(), publicId, customerId));
    expect(await accountOf(id)).toMatchObject({ customerId });
    expect(await outboxOf(id)).toEqual([]);

    const b = await workshop({
      customerId: null,
      pendingPlanCode: "basico-month",
      pendingTrialEndsAt: new Date("2020-01-01T00:00:00Z"),
    });
    const other = randomUUID();
    await handler().handle(customerRegistered(randomUUID(), b.publicId, other));
    expect((await outboxOf(b.id))[0].payload).toEqual({
      customerId: other,
      planCode: "basico-month",
    });
  });

  it("request.registered de subscription guarda subscription_id", async () => {
    const a = await workshop();
    const request = await sentRequest(a.id, "subscription.create");
    const subscriptionId = randomUUID();

    await handler().handle(
      message("request.registered", {
        requestId: request.messageId,
        repeated: false,
        resourceType: "subscription",
        resource: { id: subscriptionId, customerId: a.customerId },
      }),
    );

    expect((await accountOf(a.id)).subscriptionId).toBe(subscriptionId);
    expect((await outboxOf(a.id))[0].resolvedAt).toBeInstanceOf(Date);
  });

  it.each(["INVALID_REQUEST", "IDEMPOTENCY_CONFLICT"])(
    "request.invalid %s marca la fila failed",
    async (code) => {
      const a = await workshop();
      const request = await sentRequest(a.id, "customer.create");
      const warned = vi.spyOn(logger, "warn");
      const errors = vi.spyOn(logger, "error");

      await handler().handle(
        message("request.invalid", {
          requestId: request.messageId,
          requestType: "customer.create",
          idempotencyKey: request.idempotencyKey,
          code,
          message: "texto",
        }),
      );

      const [row] = await outboxOf(a.id);
      expect(row).toMatchObject({ status: "failed", lastError: code });
      expect(row.resolvedAt).toBeInstanceOf(Date);
      expect(code === "IDEMPOTENCY_CONFLICT" ? warned : errors).toHaveBeenCalled();
      warned.mockRestore();
      errors.mockRestore();
    },
  );

  it("request.invalid sin requestId e ignorar un tipo desconocido no lanzan", async () => {
    const a = await workshop();
    const request = await sentRequest(a.id, "customer.create");
    const code = "SIN_SOLICITUD";

    await handler().handle(
      message("request.invalid", {
        requestId: null,
        requestType: null,
        idempotencyKey: null,
        code,
      }),
    );
    await handler().handle(message("otro.tipo", {}));

    expect(await outboxOf(a.id)).toEqual(
      [request].map((row) =>
        expect.objectContaining({
          id: row.id,
          status: "pending",
          lastError: null,
          resolvedAt: null,
        }),
      ),
    );
    expect(await repo(BillingOutbox).countBy({ lastError: code })).toBe(0);
  });
});

describe("PaymentResultsHandler: avisos a los dueños", () => {
  const spy = () => {
    const notifyOwners = vi.fn(async (_notice: unknown) => undefined);
    return { notifyOwners, subject: handler(undefined, { notifyOwners } as never) };
  };
  const paymentRequired = (customerId: string, extra: Record<string, unknown> = {}) =>
    chargeData(customerId, {
      chargeType: "subscription",
      itemCode: "basico-month",
      status: "pending",
      checkoutUrl: `https://pagos.test/${randomUUID()}`,
      ...extra,
    });

  it("un cobro de suscripción por pagar avisa con el enlace, una sola vez", async () => {
    const a = await workshop();
    const data = paymentRequired(a.customerId);
    const { notifyOwners, subject } = spy();
    const first = message("charge.payment_required", data);

    await subject.handle(first);
    await subject.handle(first);
    await subject.handle(message("charge.payment_required", data));

    expect(notifyOwners).toHaveBeenCalledTimes(1);
    expect(notifyOwners).toHaveBeenCalledWith({
      subject: "Tu pago de RepairOps está pendiente",
      message: expect.any(String),
      action: { label: "Pagar ahora", url: data["checkoutUrl"] },
    });
  });

  it("un cobro por pagar que no es de suscripción no avisa", async () => {
    const a = await workshop();
    const { notifyOwners, subject } = spy();

    await subject.handle(
      message("charge.payment_required", paymentRequired(a.customerId, { chargeType: "one_off" })),
    );

    expect(notifyOwners).not.toHaveBeenCalled();
  });

  it("un cobro por pagar atrasado respecto a la aprobación no avisa", async () => {
    const a = await workshop();
    const data = paymentRequired(a.customerId);
    const { notifyOwners, subject } = spy();

    await subject.handle(message("charge.approved", { ...data, status: "approved" }));
    await subject.handle(message("charge.payment_required", data));

    expect(notifyOwners).not.toHaveBeenCalled();
  });

  it.each([
    ["expired", false, "Tu suscripción de RepairOps fue suspendida"],
    ["canceled", true, "Tu suscripción de RepairOps terminó"],
    ["expired", true, "Tu suscripción de RepairOps terminó"],
  ])(
    "subscription.status %s (cancelAtPeriodEnd %s) avisa una sola vez",
    async (status, cancelAtPeriodEnd, title) => {
      const a = await workshop();
      const data = statusData(a.customerId, { status, cancelAtPeriodEnd });
      const { notifyOwners, subject } = spy();
      const first = message("subscription.status", data);

      await subject.handle(first);
      await subject.handle(first);
      await subject.handle(message("subscription.status", data, "2026-06-02T10:00:00.000Z"));

      expect(notifyOwners).toHaveBeenCalledTimes(1);
      expect(notifyOwners).toHaveBeenCalledWith(
        expect.objectContaining({ subject: title, action: null }),
      );
    },
  );

  it("un estado atrasado, activo, en gracia o cancelado sin motivo no avisa", async () => {
    const a = await workshop();
    const data = statusData(a.customerId);
    const { notifyOwners, subject } = spy();

    await subject.handle(message("subscription.status", data, "2026-06-05T10:00:00.000Z"));
    await subject.handle(message("subscription.status", { ...data, status: "expired" }));
    await subject.handle(
      message("subscription.status", { ...data, status: "in_grace" }, "2026-06-06T10:00:00.000Z"),
    );
    await subject.handle(
      message("subscription.status", { ...data, status: "canceled" }, "2026-06-07T10:00:00.000Z"),
    );

    expect(notifyOwners).not.toHaveBeenCalled();
  });

  it("un aviso que falla se registra y no reencola el mensaje ni deshace el estado", async () => {
    const a = await workshop();
    const failing = { notifyOwners: vi.fn().mockRejectedValue(new Error("correo caído")) };
    const logged = vi.spyOn(logger, "error");

    await expect(
      handler(undefined, failing as never).handle(
        message("subscription.status", statusData(a.customerId, { status: "expired" })),
      ),
    ).resolves.toBeUndefined();

    expect(await subscriptionOf(a.id)).toMatchObject({ status: "canceled" });
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.anything(), expect.any(Error));
    logged.mockRestore();
  });
});
