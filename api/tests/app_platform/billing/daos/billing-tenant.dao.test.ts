import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { TenantFiscalProfile } from "../../../../src/app_platform/billing/entities/tenant-fiscal-profile.entity.js";
import { BillingAccount } from "../../../../src/app_platform/billing/entities/billing-account.entity.js";
import { BillingCharge } from "../../../../src/app_platform/billing/entities/billing-charge.entity.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { TenantFiscalProfileDao } from "../../../../src/app_platform/billing/daos/tenant-fiscal-profile.dao.js";
import { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { BillingChargeDao } from "../../../../src/app_platform/billing/daos/billing-charge.dao.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { runInTransaction } from "../../../../src/core/database/transaction-context.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";

const base = Date.now();
const tenantA = `${base}1`;
const tenantB = `${base}2`;
const asA = <T>(fn: () => Promise<T>) => runWithTenant(tenantA, fn);
const asB = <T>(fn: () => Promise<T>) => runWithTenant(tenantB, fn);

const profile = {
  country: "CO",
  personType: "natural" as const,
  identificationType: "13",
  identification: "1020304050",
  legalName: "Taller A",
  municipalityCode: "11001",
  email: "taller@example.com",
};

const charge = () => ({
  chargeId: randomUUID(),
  chargeType: "one_off" as const,
  itemCode: "extra-user",
  quantity: 2,
  status: "pending" as const,
  amount: "23800.00",
  currency: "COP",
  taxRate: "19.00",
  lines: [],
  occurredAt: new Date("2026-01-01T00:00:00Z"),
});

const message = (key: string) => ({
  target: "payments" as const,
  type: "charge.create",
  idempotencyKey: key,
  payload: { itemCode: "extra-user", quantity: 1 },
  requestHash: "a".repeat(64),
});

let profiles: TenantFiscalProfileDao;
let accounts: BillingAccountDao;
let charges: BillingChargeDao;
let outbox: BillingOutboxDao;

beforeAll(async () => {
  await AppDataSource.initialize();
  profiles = new TenantFiscalProfileDao(AppDataSource.getRepository(TenantFiscalProfile));
  accounts = new BillingAccountDao(AppDataSource.getRepository(BillingAccount));
  charges = new BillingChargeDao(AppDataSource.getRepository(BillingCharge));
  outbox = new BillingOutboxDao(AppDataSource.getRepository(BillingOutbox));
});

afterAll(async () => {
  await AppDataSource.destroy();
});

describe("TenantFiscalProfileDao tenant isolation", () => {
  it("un taller no lee, edita ni borra el perfil fiscal de otro", async () => {
    const created = await asA(() => profiles.create(profile));
    expect(created.tenantId).toBe(tenantA);
    await asB(async () => {
      expect(await profiles.findOne({})).toBeNull();
      expect(await profiles.findById(created.id)).toBeNull();
      expect(await profiles.update(created.id, { legalName: "Ajeno" })).toBeNull();
      expect(await profiles.delete(created.id)).toBe(false);
    });
    expect((await asA(() => profiles.findById(created.id)))?.legalName).toBe("Taller A");
  });

  it("findByTenantIdAcrossTenants resuelve el perfil sin tenant en contexto", async () => {
    expect((await profiles.findByTenantIdAcrossTenants(tenantA))?.legalName).toBe("Taller A");
    expect(await profiles.findByTenantIdAcrossTenants(tenantB)).toBeNull();
  });
});

describe("BillingAccountDao tenant isolation", () => {
  it("un taller no lee ni edita la cuenta de cobro de otro", async () => {
    const customerId = randomUUID();
    const created = await asA(() => accounts.create({ customerId }));
    await asB(async () => {
      expect(await accounts.findOne({})).toBeNull();
      expect(await accounts.findById(created.id)).toBeNull();
      expect(await accounts.update(created.id, { checkoutUrl: "https://ajeno.test" })).toBeNull();
    });
    expect((await asA(() => accounts.findOne({})))?.checkoutUrl).toBeNull();
    expect((await accounts.findByCustomerIdAcrossTenants(customerId))?.tenantId).toBe(tenantA);
  });
});

describe("BillingChargeDao tenant isolation", () => {
  it("un taller no lee ni edita los cobros de otro", async () => {
    const data = charge();
    const created = await asA(() => charges.create(data));
    expect(created).toMatchObject({ invoiceStatus: "not_requested", invoiceAttempt: 1 });
    await asB(async () => {
      expect(await charges.findAll()).toEqual([]);
      expect(await charges.findById(created.id)).toBeNull();
      expect(await charges.update(created.id, { status: "approved" })).toBeNull();
    });
    expect((await asA(() => charges.findById(created.id)))?.status).toBe("pending");
    expect((await charges.findByChargeIdAcrossTenants(data.chargeId))?.tenantId).toBe(tenantA);
  });
});

describe("BillingOutboxDao", () => {
  it("un taller no lee ni edita el outbox de otro", async () => {
    const created = await asA(() => outbox.enqueue(message(`charge:${base}:iso`)));
    expect(created).toMatchObject({ tenantId: tenantA, status: "pending", attempts: 0 });
    await asB(async () => {
      expect(await outbox.findAll()).toEqual([]);
      expect(await outbox.findById(created.id)).toBeNull();
      expect(await outbox.update(created.id, { status: "failed" })).toBeNull();
    });
    expect((await outbox.findByMessageIdAcrossTenants(created.messageId))?.status).toBe("pending");
  });

  it("repetir la clave con el mismo hash devuelve la misma fila", async () => {
    const data = message(`charge:${base}:repeat`);
    const [first, second] = await asA(() =>
      Promise.all([outbox.enqueue(data), outbox.enqueue(data)]),
    );
    const third = await asA(() => runInTransaction(() => outbox.enqueue(data)));
    expect(second.messageId).toBe(first.messageId);
    expect(third.messageId).toBe(first.messageId);
  });

  it("la misma clave con otro hash lanza IDEMPOTENCY_KEY_REUSED", async () => {
    const data = message(`charge:${base}:hash`);
    await asA(() => outbox.enqueue(data));
    await expect(
      asA(() => outbox.enqueue({ ...data, requestHash: "b".repeat(64) })),
    ).rejects.toMatchObject({ errorCode: "IDEMPOTENCY_KEY_REUSED", status: 409 });
  });

  it("la clave usada por otro taller no le entrega su mensaje", async () => {
    const data = message(`charge:${base}:cross`);
    await asA(() => outbox.enqueue(data));
    await expect(asB(() => outbox.enqueue(data))).rejects.toMatchObject({
      errorCode: "IDEMPOTENCY_KEY_REUSED",
    });
  });
});

describe("BillingOutboxDao para el relay", () => {
  it("lee los pendientes de todos los talleres en orden de creación y por destino", async () => {
    const first = await asA(() => outbox.enqueue(message(`relay:${base}:1`)));
    const second = await asB(() => outbox.enqueue(message(`relay:${base}:2`)));
    const rows = await outbox.findPendingAcrossTenants("payments", 1000);
    const ids = rows.map((row) => row.messageId);
    expect(ids.indexOf(first.messageId)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(second.messageId)).toBeGreaterThan(ids.indexOf(first.messageId));
    expect(rows.every((row) => row.target === "payments")).toBe(true);
    expect(await outbox.findPendingAcrossTenants("payments", 1)).toHaveLength(1);
  });

  it("cuenta los fallos, marca failed al llegar al tope y no revive filas cerradas", async () => {
    const created = await asA(() => outbox.enqueue(message(`relay:${base}:fail`)));
    expect(await outbox.recordFailureAcrossTenants(created.id, "uno", 2)).toBe("pending");
    expect(await outbox.recordFailureAcrossTenants(created.id, "dos", 2)).toBe("failed");
    expect(await outbox.recordFailureAcrossTenants(created.id, "tres", 2)).toBeNull();
    await outbox.markSentAcrossTenants(created.id);
    expect(await outbox.findByMessageIdAcrossTenants(created.messageId)).toMatchObject({
      status: "failed",
      attempts: 2,
      lastError: "dos",
    });
  });

  it("markSentAcrossTenants cierra una fila pendiente", async () => {
    const created = await asB(() => outbox.enqueue(message(`relay:${base}:sent`)));
    await outbox.markSentAcrossTenants(created.id);
    const stored = await outbox.findByMessageIdAcrossTenants(created.messageId);
    expect(stored?.status).toBe("sent");
  });
});
