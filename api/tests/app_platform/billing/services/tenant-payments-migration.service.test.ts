import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { AuditLog } from "../../../../src/core/audit/entities/audit-log.entity.js";
import { AuditLogDao } from "../../../../src/core/audit/daos/audit-log.dao.js";
import { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import { BillingAccount } from "../../../../src/app_platform/billing/entities/billing-account.entity.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import {
  Subscription,
  type SubscriptionStatus,
} from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import { Plan } from "../../../../src/app_platform/billing/entities/plan.entity.js";
import { TenantFiscalProfile } from "../../../../src/app_platform/billing/entities/tenant-fiscal-profile.entity.js";
import { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import { TenantFiscalProfileDao } from "../../../../src/app_platform/billing/daos/tenant-fiscal-profile.dao.js";
import { FiscalProfileService } from "../../../../src/app_platform/billing/services/fiscal-profile.service.js";
import { NoopFiscalProfileSavedHook } from "../../../../src/app_platform/billing/services/fiscal-profile-saved.hook.js";
import { TenantPaymentsMigrationService } from "../../../../src/app_platform/billing/services/tenant-payments-migration.service.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";

const base = Date.now();
let next = 0;

const profile = {
  country: "CO" as const,
  personType: "legal" as const,
  identificationType: "31",
  identification: "900123456-7",
  legalName: "Taller de ejemplo SAS",
  municipalityCode: "11001",
  taxRegime: null,
  postalCode: null,
  email: "facturas@example.com",
};

const DAY = 24 * 60 * 60_000;

let service: TenantPaymentsMigrationService;

beforeAll(async () => {
  await AppDataSource.initialize();
  const accounts = new BillingAccountDao(AppDataSource.getRepository(BillingAccount));
  const outbox = new BillingOutboxDao(AppDataSource.getRepository(BillingOutbox));
  const tenants = AppDataSource.getRepository(Tenant);
  service = new TenantPaymentsMigrationService(
    new FiscalProfileService(
      new TenantFiscalProfileDao(AppDataSource.getRepository(TenantFiscalProfile)),
      accounts,
      outbox,
      tenants,
      new AuditLogService(new AuditLogDao(AppDataSource.getRepository(AuditLog))),
      new NoopFiscalProfileSavedHook(),
    ),
    new SubscriptionDao(AppDataSource.getRepository(Subscription)),
    accounts,
    outbox,
    tenants,
  );
});

afterAll(async () => {
  await AppDataSource.destroy();
});

interface Options {
  withProfile?: boolean;
  status?: SubscriptionStatus;
  periodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
}

async function seed({
  withProfile = true,
  status = "active",
  periodEnd = new Date(Date.now() + 10 * DAY),
  cancelAtPeriodEnd = false,
}: Options = {}) {
  const id = `${base}${next++}`;
  await ensureFixtureTenant(AppDataSource.manager, id);
  await AppDataSource.query(
    `UPDATE tenants SET country = 'CO', billing_provider = 'wompi', currency = 'COP' WHERE id = $1`,
    [id],
  );
  const { publicId } = await AppDataSource.getRepository(Tenant).findOneByOrFail({ id });
  const plan = await AppDataSource.getRepository(Plan).findOneByOrFail({ key: "basico" });
  await AppDataSource.getRepository(Subscription).save({
    tenantId: id,
    planId: plan.id,
    status,
    billingInterval: "month",
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd,
  });
  if (withProfile) {
    await AppDataSource.getRepository(TenantFiscalProfile).save({ ...profile, tenantId: id });
  }
  return { id, publicId, periodEnd };
}

const rows = (tenantId: string) =>
  AppDataSource.getRepository(BillingOutbox).find({ where: { tenantId }, order: { id: "ASC" } });
const account = (tenantId: string) =>
  AppDataSource.getRepository(BillingAccount).findOneBy({ tenantId });

describe("TenantPaymentsMigrationService", () => {
  it("sin --apply no escribe e imprime el estado del taller", async () => {
    const tenant = await seed();

    const lines = (await service.run(tenant.publicId, false)).join("\n");

    expect(await rows(tenant.id)).toEqual([]);
    expect(await account(tenant.id)).toBeNull();
    expect(lines).toContain("Estado: active");
    expect(lines).toContain("Plan: basico");
    expect(lines).toContain("Intervalo: month");
    expect(lines).toContain(tenant.periodEnd.toISOString());
    expect(lines).toContain("Perfil fiscal: sí");
    expect(lines).toContain("Cuenta de cobro: no");
  });

  it("dos --apply encolan un solo customer.create y dejan el plan esperando", async () => {
    const tenant = await seed();

    await service.run(tenant.publicId, true);
    const [first] = await rows(tenant.id);
    await service.run(tenant.publicId, true);

    const queued = await rows(tenant.id);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      target: "payments",
      type: "customer.create",
      idempotencyKey: `customer:${tenant.publicId}`,
      status: "pending",
      messageId: first.messageId,
    });
    expect(await account(tenant.id)).toMatchObject({
      pendingPlanCode: "basico-month",
      pendingTrialEndsAt: tenant.periodEnd,
      customerId: null,
      subscriptionId: null,
    });
  });

  it("no pisa el plan que el dueño dejó esperando", async () => {
    const tenant = await seed();
    await AppDataSource.getRepository(BillingAccount).save({
      tenantId: tenant.id,
      pendingPlanCode: "cadena-year",
    });

    await service.run(tenant.publicId, true);

    expect(await account(tenant.id)).toMatchObject({ pendingPlanCode: "cadena-year" });
    expect(await rows(tenant.id)).toHaveLength(1);
  });

  it("vencimiento pasado no encola", async () => {
    const tenant = await seed({ periodEnd: new Date(Date.now() - DAY) });

    const lines = (await service.run(tenant.publicId, true)).join("\n");

    expect(await rows(tenant.id)).toEqual([]);
    expect(await account(tenant.id)).toBeNull();
    expect(lines).toContain("ya venció");
  });

  it.each([
    [{ status: "past_due" as const }, "past_due"],
    [{ status: "canceled" as const }, "canceled"],
    [{ cancelAtPeriodEnd: true }, "canceló la renovación"],
  ])("sin un periodo que se vaya a renovar (%o) no encola", async (options, reason) => {
    const tenant = await seed(options);

    const lines = (await service.run(tenant.publicId, true)).join("\n");

    expect(await rows(tenant.id)).toEqual([]);
    expect(lines).toContain(reason);
  });

  it("sin perfil fiscal crea solo la cuenta vacía y lo avisa", async () => {
    const tenant = await seed({ withProfile: false });

    const lines = (await service.run(tenant.publicId, true)).join("\n");
    await service.run(tenant.publicId, true);

    expect(await rows(tenant.id)).toEqual([]);
    expect(await account(tenant.id)).toMatchObject({
      customerId: null,
      subscriptionId: null,
      pendingPlanCode: null,
      pendingTrialEndsAt: null,
    });
    expect(lines).toContain("perfil fiscal en la pantalla");
  });

  it("con el cliente ya registrado, repetir encola un solo subscription.create", async () => {
    const tenant = await seed();
    const customerId = randomUUID();
    await AppDataSource.getRepository(BillingAccount).save({ tenantId: tenant.id, customerId });

    await service.run(tenant.publicId, true);
    await service.run(tenant.publicId, true);

    const queued = await rows(tenant.id);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      type: "subscription.create",
      idempotencyKey: `subscription:${tenant.publicId}:migration`,
      payload: {
        customerId,
        planCode: "basico-month",
        trialEndsAt: tenant.periodEnd.toISOString(),
      },
    });
  });

  it("un subscription.create rechazado vuelve a quedar pendiente al repetir", async () => {
    const tenant = await seed();
    await AppDataSource.getRepository(BillingAccount).save({
      tenantId: tenant.id,
      customerId: randomUUID(),
    });
    await service.run(tenant.publicId, true);
    const [first] = await rows(tenant.id);
    await AppDataSource.getRepository(BillingOutbox).update(first.id, {
      status: "failed",
      lastError: "INVALID_REQUEST",
      resolvedAt: new Date(),
    });

    await service.run(tenant.publicId, true);

    const queued = await rows(tenant.id);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ status: "pending", resolvedAt: null, lastError: null });
  });

  it("con un subscription.create ya pedido por otra vía no encola otro", async () => {
    const tenant = await seed();
    await AppDataSource.getRepository(BillingAccount).save({
      tenantId: tenant.id,
      customerId: randomUUID(),
    });
    await AppDataSource.getRepository(BillingOutbox).save({
      tenantId: tenant.id,
      messageId: randomUUID(),
      target: "payments",
      type: "subscription.create",
      idempotencyKey: `subscription:${tenant.publicId}:${randomUUID()}`,
      payload: {},
      requestHash: "x",
      status: "sent",
    });

    await service.run(tenant.publicId, true);

    expect(await rows(tenant.id)).toHaveLength(1);
  });

  it("con la suscripción ya creada en pagos no toca nada", async () => {
    const tenant = await seed();
    const subscriptionId = randomUUID();
    await AppDataSource.getRepository(BillingAccount).save({
      tenantId: tenant.id,
      customerId: randomUUID(),
      subscriptionId,
    });

    await service.run(tenant.publicId, true);

    expect(await rows(tenant.id)).toEqual([]);
    expect(await account(tenant.id)).toMatchObject({ subscriptionId });
  });

  it("muestra cada mensaje con su estado, respuesta y código, sin el texto del broker", async () => {
    const tenant = await seed();
    await service.run(tenant.publicId, true);
    const [row] = await rows(tenant.id);
    const resolvedAt = new Date();
    await AppDataSource.getRepository(BillingOutbox).update(row.id, {
      status: "sent",
      resolvedAt,
    });
    expect((await service.run(tenant.publicId, false)).join("\n")).toContain(
      `customer.create: sent, resuelto ${resolvedAt.toISOString()}, error -`,
    );

    await AppDataSource.getRepository(BillingOutbox).update(row.id, {
      status: "failed",
      lastError: "connect ECONNREFUSED 10.0.0.1",
    });
    const lines = (await service.run(tenant.publicId, false)).join("\n");
    expect(lines).toContain("error fallo de publicación");
    expect(lines).not.toContain("ECONNREFUSED");
  });

  it.each(["stripeSubscriptionId", "stripeExtrasSubscriptionId"] as const)(
    "con cobro recurrente en la pasarela anterior (%s) lo indica y al escribir lo avisa",
    async (column) => {
      const tenant = await seed();
      const legacyId = `sub_${tenant.id}`;
      await AppDataSource.getRepository(Subscription).update(
        { tenantId: tenant.id },
        { [column]: legacyId },
      );

      const read = (await service.run(tenant.publicId, false)).join("\n");
      const applied = (await service.run(tenant.publicId, true)).join("\n");

      expect(read).toContain("Cobro recurrente en la pasarela anterior: sí");
      expect(read).not.toContain("AVISO");
      expect(applied).toContain("AVISO: cancela en la pasarela anterior");
      expect(read + applied).not.toContain(legacyId);
      expect(await rows(tenant.id)).toHaveLength(1);
    },
  );

  it("sin cobro recurrente en la pasarela anterior no avisa", async () => {
    const tenant = await seed();

    const lines = (await service.run(tenant.publicId, true)).join("\n");

    expect(lines).toContain("Cobro recurrente en la pasarela anterior: no");
    expect(lines).not.toContain("AVISO");
  });

  it("solo toca el taller pedido", async () => {
    const a = await seed();
    const b = await seed();

    await service.run(a.publicId, true);

    expect(await rows(b.id)).toEqual([]);
    expect(await account(b.id)).toBeNull();
  });

  it("un taller que no existe falla", async () => {
    await expect(service.run(randomUUID(), true)).rejects.toThrow("No existe");
    await expect(service.run("no-es-un-id", true)).rejects.toThrow("No existe");
  });
});
