import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Repository } from "typeorm";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { AuditLog } from "../../../../src/core/audit/entities/audit-log.entity.js";
import { AuditLogDao } from "../../../../src/core/audit/daos/audit-log.dao.js";
import { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { BillingAccount } from "../../../../src/app_platform/billing/entities/billing-account.entity.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { TenantFiscalProfile } from "../../../../src/app_platform/billing/entities/tenant-fiscal-profile.entity.js";
import { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { TenantFiscalProfileDao } from "../../../../src/app_platform/billing/daos/tenant-fiscal-profile.dao.js";
import { FiscalProfileService } from "../../../../src/app_platform/billing/services/fiscal-profile.service.js";
import {
  NoopFiscalProfileSavedHook,
  type FiscalProfileSavedHook,
} from "../../../../src/app_platform/billing/services/fiscal-profile-saved.hook.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";

const base = Date.now();
let next = 0;

const co = {
  personType: "legal" as const,
  identificationType: "31",
  identification: "900123456-7",
  legalName: "Taller de ejemplo SAS",
  municipalityCode: "11001",
  email: "facturas@example.com",
};

let profiles: TenantFiscalProfileDao;
let accounts: BillingAccountDao;
let outbox: BillingOutboxDao;

beforeAll(async () => {
  await AppDataSource.initialize();
  profiles = new TenantFiscalProfileDao(AppDataSource.getRepository(TenantFiscalProfile));
  accounts = new BillingAccountDao(AppDataSource.getRepository(BillingAccount));
  outbox = new BillingOutboxDao(AppDataSource.getRepository(BillingOutbox));
});

afterAll(async () => {
  await AppDataSource.destroy();
});

const service = (
  hook: FiscalProfileSavedHook = new NoopFiscalProfileSavedHook(),
  tenants: Repository<Tenant> = AppDataSource.getRepository(Tenant),
) =>
  new FiscalProfileService(
    profiles,
    accounts,
    outbox,
    tenants,
    new AuditLogService(new AuditLogDao(AppDataSource.getRepository(AuditLog))),
    hook,
  );

/** Taller nuevo en Colombia, con su id interno y público. */
async function coTenant(): Promise<{ id: string; publicId: string }> {
  const id = `${base}${next++}`;
  await ensureFixtureTenant(AppDataSource.manager, id);
  await AppDataSource.query(
    `UPDATE tenants SET country = 'CO', billing_provider = 'wompi', currency = 'COP' WHERE id = $1`,
    [id],
  );
  const { publicId } = await AppDataSource.getRepository(Tenant).findOneByOrFail({ id });
  return { id, publicId };
}

const rows = (tenantId: string) => AppDataSource.getRepository(BillingOutbox).findBy({ tenantId });

describe("FiscalProfileService.require", () => {
  it("sin perfil lanza 422 FISCAL_PROFILE_REQUIRED", async () => {
    const { id } = await coTenant();
    await expect(runWithTenant(id, () => service().require())).rejects.toMatchObject({
      status: 422,
      errorCode: "FISCAL_PROFILE_REQUIRED",
    });
  });

  it("con perfil lo devuelve", async () => {
    const { id } = await coTenant();
    await runWithTenant(id, () => service().save(co));
    const found = await runWithTenant(id, () => service().require());
    expect(found).toMatchObject({ ...co, country: "CO", taxRegime: null, postalCode: null });
  });
});

describe("FiscalProfileService.save", () => {
  it("guardar dos veces encola un solo customer.create", async () => {
    const { id, publicId } = await coTenant();
    await runWithTenant(id, () => service().save(co));
    await runWithTenant(id, () => service().save({ ...co, legalName: "Nombre corregido" }));

    const queued = await rows(id);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      target: "payments",
      type: "customer.create",
      idempotencyKey: `customer:${publicId}`,
      status: "pending",
    });
    expect(queued[0].payload).toEqual({
      productReference: publicId,
      name: "Nombre corregido",
      email: co.email,
      country: "CO",
      taxIdentification: co.identification,
    });
    const stored = await runWithTenant(id, () => service().find());
    expect(stored?.legalName).toBe("Nombre corregido");
  });

  it("corregir con el alta pendiente reemplaza el contenido y conserva el mensaje", async () => {
    const { id } = await coTenant();
    await runWithTenant(id, () => service().save(co));
    const [first] = await rows(id);
    await AppDataSource.getRepository(BillingOutbox).update(first.id, {
      attempts: 2,
      lastError: "Sin confirmación del broker",
    });

    await runWithTenant(id, () => service().save({ ...co, email: "otro@example.com" }));

    const queued = await rows(id);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      status: "pending",
      messageId: first.messageId,
      attempts: 2,
      lastError: "Sin confirmación del broker",
    });
    expect(queued[0].payload).toMatchObject({ email: "otro@example.com" });
  });

  it("con el alta ya enviada no cambia el mensaje", async () => {
    const { id } = await coTenant();
    await runWithTenant(id, () => service().save(co));
    const [first] = await rows(id);
    await AppDataSource.getRepository(BillingOutbox).update(first.id, { status: "sent" });

    await runWithTenant(id, () => service().save({ ...co, email: "otro@example.com" }));

    expect((await rows(id))[0]).toMatchObject({ status: "sent", payload: { email: co.email } });
  });

  it("dos guardados simultáneos dejan un perfil y un customer.create", async () => {
    const { id } = await coTenant();
    await runWithTenant(id, () => Promise.all([service().save(co), service().save(co)]));
    expect(await rows(id)).toHaveLength(1);
    expect(await AppDataSource.getRepository(TenantFiscalProfile).countBy({ tenantId: id })).toBe(1);
  });

  it("con customerId ya registrado no encola", async () => {
    const { id } = await coTenant();
    await runWithTenant(id, () => accounts.create({ customerId: randomUUID() }));
    await runWithTenant(id, () => service().save(co));
    expect(await rows(id)).toEqual([]);
  });

  it("si el alta falló, guardar de nuevo la reencola con los datos corregidos", async () => {
    const { id } = await coTenant();
    await runWithTenant(id, () => service().save(co));
    const [failed] = await rows(id);
    await AppDataSource.getRepository(BillingOutbox).update(failed.id, {
      status: "failed",
      attempts: 3,
      lastError: "INVALID_REQUEST",
      resolvedAt: new Date(),
    });

    await runWithTenant(id, () => service().save({ ...co, email: "otro@example.com" }));

    const queued = await rows(id);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      status: "pending",
      attempts: 0,
      lastError: null,
      resolvedAt: null,
      idempotencyKey: failed.idempotencyKey,
    });
    expect(queued[0].messageId).toBe(failed.messageId);
    expect(queued[0].payload).toMatchObject({ email: "otro@example.com" });
  });

  it("llama al punto de extensión dentro de la transacción: si falla, no queda nada", async () => {
    const { id } = await coTenant();
    const failing: FiscalProfileSavedHook = {
      onSaved: async () => {
        throw new Error("falla el enganche");
      },
    };
    await expect(runWithTenant(id, () => service(failing).save(co))).rejects.toThrow(
      "falla el enganche",
    );
    expect(await runWithTenant(id, () => service().find())).toBeNull();
    expect(await rows(id)).toEqual([]);
  });

  it("anota la bitácora sin la identificación completa ni el correo", async () => {
    const { id, publicId } = await coTenant();
    await runWithTenant(id, () => service().save(co));
    const [entry] = await AppDataSource.getRepository(AuditLog).findBy({ tenantId: id });
    expect(entry).toMatchObject({
      action: "billing.fiscal_profile_saved",
      entity: "fiscal_profile",
      entityId: publicId,
      details: { country: "CO", identification: "*******56-7" },
    });
    expect(JSON.stringify(entry)).not.toContain(co.identification);
    expect(JSON.stringify(entry)).not.toContain(co.email);
  });

  it("de una identificación corta no muestra más de la mitad", async () => {
    const { id } = await coTenant();
    await runWithTenant(id, () => service().save({ ...co, identification: "12345" }));
    const [entry] = await AppDataSource.getRepository(AuditLog).findBy({ tenantId: id });
    expect(entry.details).toMatchObject({ identification: "***45" });
  });

  it("un taller no lee ni pisa el perfil de otro", async () => {
    const a = await coTenant();
    const b = await coTenant();
    await runWithTenant(a.id, () => service().save(co));
    expect(await runWithTenant(b.id, () => service().find())).toBeNull();
    await runWithTenant(b.id, () => service().save({ ...co, legalName: "Taller B" }));
    expect((await runWithTenant(a.id, () => service().find()))?.legalName).toBe(co.legalName);
    expect((await rows(b.id))[0].payload).toMatchObject({ productReference: b.publicId });
  });

  it("un país distinto de CO y MX responde 422 FISCAL_COUNTRY_UNSUPPORTED", async () => {
    const tenants = {
      findOneByOrFail: async () => ({ country: "PE", publicId: "x" }),
    } as unknown as Repository<Tenant>;
    const { id } = await coTenant();
    const unsupported = service(undefined, tenants);
    for (const call of [() => unsupported.inputType(), () => unsupported.save(co)]) {
      await expect(runWithTenant(id, call)).rejects.toMatchObject({
        status: 422,
        errorCode: "FISCAL_COUNTRY_UNSUPPORTED",
      });
    }
    expect(await rows(id)).toEqual([]);
  });
});

describe("BillingOutboxDao para el perfil fiscal", () => {
  const message = (idempotencyKey: string) => ({
    target: "payments" as const,
    type: "customer.create",
    idempotencyKey,
    payload: {},
    requestHash: "a".repeat(64),
  });

  it("un taller no reemplaza el mensaje sin enviar de otro", async () => {
    const a = await coTenant();
    const b = await coTenant();
    const row = await runWithTenant(a.id, () => outbox.enqueue(message(`requeue:${a.publicId}`)));
    const replace = () =>
      outbox.replaceUnsent("payments", row.idempotencyKey, { ajeno: true });
    await runWithTenant(b.id, replace);
    expect((await rows(a.id))[0]).toMatchObject({ status: "pending", payload: {} });
    await AppDataSource.getRepository(BillingOutbox).update(row.id, { status: "failed" });
    await runWithTenant(b.id, replace);
    expect((await rows(a.id))[0]).toMatchObject({ status: "failed", payload: {} });
  });

  it("rechaza una clave de más de 200 caracteres", async () => {
    const { id } = await coTenant();
    await expect(runWithTenant(id, () => outbox.enqueue(message("k".repeat(201))))).rejects.toThrow(
      "200",
    );
  });
});
