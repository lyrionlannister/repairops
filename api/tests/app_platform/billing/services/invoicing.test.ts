import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { container } from "tsyringe";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { registerRepositories } from "../../../../src/core/di/register-repositories.js";
import { logger } from "../../../../src/core/logging/logger.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { BillingChargeDao } from "../../../../src/app_platform/billing/daos/billing-charge.dao.js";
import { BillingInboxDao } from "../../../../src/app_platform/billing/daos/billing-inbox.dao.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import type { CatalogDao } from "../../../../src/app_platform/billing/daos/catalog.dao.js";
import { TenantFiscalProfileDao } from "../../../../src/app_platform/billing/daos/tenant-fiscal-profile.dao.js";
import {
  BillingCharge,
  type BillingChargeLine,
} from "../../../../src/app_platform/billing/entities/billing-charge.entity.js";
import { BillingInbox } from "../../../../src/app_platform/billing/entities/billing-inbox.entity.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { TenantFiscalProfile } from "../../../../src/app_platform/billing/entities/tenant-fiscal-profile.entity.js";
import type { InboundMessage } from "../../../../src/app_platform/billing/messaging/messaging.types.js";
import "../../../../src/app_platform/billing/register-billing-hooks.js";
import { CHARGE_APPLIED_HOOK } from "../../../../src/app_platform/billing/services/charge-applied.hook.js";
import { FISCAL_PROFILE_SAVED_HOOK } from "../../../../src/app_platform/billing/services/fiscal-profile-saved.hook.js";
import { InvoiceRequestService } from "../../../../src/app_platform/billing/services/invoice-request.service.js";
import { InvoicingResultsHandler } from "../../../../src/app_platform/billing/services/invoicing-results.handler.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";

const ISSUER = "0b0f6c0e-6c1f-4a53-9d2e-3f0b7f1f2a10";
const base = Date.now();
let next = 0;
const repo = <T extends object>(entity: new () => T) => AppDataSource.getRepository(entity);

beforeAll(async () => {
  await AppDataSource.initialize();
  registerRepositories();
});

afterAll(async () => {
  await AppDataSource.destroy();
});

const catalog = {
  application: async () => ({
    issuerByCountry: { CO: ISSUER },
    countriesWithoutInvoicing: ["MX"],
  }),
} as unknown as CatalogDao;

const service = (copy: CatalogDao = catalog) =>
  new InvoiceRequestService(
    new BillingChargeDao(repo(BillingCharge)),
    new BillingOutboxDao(repo(BillingOutbox)),
    new TenantFiscalProfileDao(repo(TenantFiscalProfile)),
    copy,
    repo(Tenant),
  );

const results = () =>
  new InvoicingResultsHandler(
    new BillingInboxDao(repo(BillingInbox)),
    new BillingOutboxDao(repo(BillingOutbox)),
    new BillingChargeDao(repo(BillingCharge)),
  );

async function workshop(country: "CO" | "MX" = "CO", withProfile = true): Promise<string> {
  const id = `${base}${next++}`;
  await ensureFixtureTenant(AppDataSource.manager, id);
  if (country === "CO") {
    await repo(Tenant).update({ id }, { country, billingProvider: "wompi", currency: "COP" });
  }
  if (withProfile) {
    await repo(TenantFiscalProfile).insert({
      tenantId: id,
      country,
      personType: "natural",
      identificationType: "13",
      identification: "900123456",
      legalName: "Taller de ejemplo",
      municipalityCode: "11001",
      email: "taller@example.com",
    });
  }
  return id;
}

const line: BillingChargeLine = {
  itemCode: "extra-user",
  description: "Usuario extra",
  quantity: "2",
  unitPrice: "10000",
  taxCode: "01",
  taxRate: "19.00",
  unitMeasureCode: "94",
  totalIncludesTax: false,
};

async function chargeOf(
  tenantId: string,
  extra: Partial<BillingCharge> = {},
): Promise<BillingCharge> {
  const saved = await repo(BillingCharge).save(
    repo(BillingCharge).create({
      tenantId,
      chargeId: randomUUID(),
      chargeType: "one_off",
      itemCode: "extra-user",
      quantity: 2,
      status: "approved",
      amount: "23800.00",
      currency: "COP",
      taxRate: "19.00",
      lines: [line],
      occurredAt: new Date(),
      ...extra,
    }),
  );
  return reload(saved);
}

const reload = ({ id }: BillingCharge) => repo(BillingCharge).findOneByOrFail({ id });
const outboxOf = (tenantId: string) =>
  repo(BillingOutbox).find({ where: { tenantId }, order: { id: "ASC" } });
const request = (charge: BillingCharge) =>
  runWithTenant(charge.tenantId, () => service().request(charge));
const retry = (tenantId: string) =>
  runWithTenant(tenantId, () => service().retryRejected(tenantId));

const message = (type: string, data: Record<string, unknown>): InboundMessage => ({
  version: 1,
  messageId: randomUUID(),
  type,
  occurredAt: "2026-06-01T10:00:00.000Z",
  data,
});

const fiscalResult = (type: string, idempotencyKey: string, documentId: string = randomUUID()) =>
  message(type, { documentId, documentType: "invoice", idempotencyKey });

describe("InvoiceRequestService", () => {
  it("reemplaza las reacciones por defecto en el contenedor", () => {
    expect(container.resolve(CHARGE_APPLIED_HOOK)).toBeInstanceOf(InvoiceRequestService);
    expect(container.resolve(FISCAL_PROFILE_SAVED_HOOK)).toBeInstanceOf(InvoiceRequestService);
  });

  it("tenant MX: pending_country y nada en el outbox", async () => {
    const charge = await chargeOf(await workshop("MX"));

    await request(charge);

    expect((await reload(charge)).invoiceStatus).toBe("pending_country");
    expect(await outboxOf(charge.tenantId)).toHaveLength(0);
  });

  it("tenant CO: invoice.requested con issuerId del catálogo y referenceCode = itemCode", async () => {
    const charge = await chargeOf(await workshop());

    await request(charge);

    expect((await reload(charge)).invoiceStatus).toBe("requested");
    const [sent] = await outboxOf(charge.tenantId);
    expect(sent).toMatchObject({
      target: "invoicing",
      type: "invoice.requested",
      idempotencyKey: charge.chargeId,
    });
    expect(sent.payload).toEqual({
      issuerId: ISSUER,
      currency: "COP",
      recipient: {
        identification: "900123456",
        personType: "individual",
        name: "Taller de ejemplo",
        fiscal: { identificationType: "13", municipalityCode: "11001" },
      },
      items: [
        {
          referenceCode: "extra-user",
          name: "Usuario extra",
          quantity: "2.00",
          unitPrice: "10000.00",
          fiscal: { unitMeasureCode: "94" },
          taxes: [{ type: "rate", code: "01", rate: "19.00" }],
        },
      ],
      payments: [{ form: "cash", methodCode: "48", amount: "23800.00" }],
    });
  });

  it("totalIncludesTax: true no se factura y se registra un error", async () => {
    const logged = vi.spyOn(logger, "error");
    const charge = await chargeOf(await workshop(), {
      lines: [{ ...line, totalIncludesTax: true }],
    });

    await request(charge);

    expect((await reload(charge)).invoiceStatus).toBe("not_requested");
    expect(await outboxOf(charge.tenantId)).toHaveLength(0);
    expect(logged).toHaveBeenCalledWith(expect.any(String), { chargeId: charge.chargeId });
    logged.mockRestore();
  });

  it.each([
    ["catálogo sin copia", null, "Catálogo sin copia, no se factura", {}],
    [
      "catálogo con datos pero sin emisor para CO",
      { issuerByCountry: {}, countriesWithoutInvoicing: ["MX"] },
      "El país no tiene emisor en el catálogo, no se factura",
      { country: "CO" },
    ],
  ])("%s deja el cobro sin pedir", async (_case, application, text, context) => {
    const logged = vi.spyOn(logger, "error");
    const charge = await chargeOf(await workshop());
    const copy = { application: async () => application } as unknown as CatalogDao;

    await runWithTenant(charge.tenantId, () => service(copy).request(charge));

    expect((await reload(charge)).invoiceStatus).toBe("not_requested");
    expect(await outboxOf(charge.tenantId)).toHaveLength(0);
    expect(logged).toHaveBeenCalledWith(text, { chargeId: charge.chargeId, ...context });
    logged.mockRestore();
  });

  it("sin perfil fiscal queda rejected y no lanza", async () => {
    const charge = await chargeOf(await workshop("CO", false));

    await request(charge);

    expect((await reload(charge)).invoiceStatus).toBe("rejected");
    expect(await outboxOf(charge.tenantId)).toHaveLength(0);
  });

  it("rechazada y perfil corregido: la clave es <chargeId>:2", async () => {
    const charge = await chargeOf(await workshop());
    await request(charge);
    await results().handle(fiscalResult("document.rejected", charge.chargeId));

    await retry(charge.tenantId);

    expect(await reload(charge)).toMatchObject({ invoiceStatus: "requested", invoiceAttempt: 2 });
    expect((await outboxOf(charge.tenantId)).map((row) => row.idempotencyKey)).toEqual([
      charge.chargeId,
      `${charge.chargeId}:2`,
    ]);
  });

  it("retryRejected de un taller no toca los cobros de otro", async () => {
    const a = await chargeOf(await workshop(), { invoiceStatus: "rejected" });
    const b = await chargeOf(await workshop(), { invoiceStatus: "rejected" });

    await retry(a.tenantId);

    expect(await reload(a)).toMatchObject({ invoiceStatus: "requested", invoiceAttempt: 2 });
    expect(await reload(b)).toMatchObject({ invoiceStatus: "rejected", invoiceAttempt: 1 });
    expect(await outboxOf(b.tenantId)).toHaveLength(0);
  });
});

describe("InvoicingResultsHandler", () => {
  it("document.accepted guarda document_id", async () => {
    const charge = await chargeOf(await workshop(), { invoiceStatus: "requested" });
    const documentId = randomUUID();

    await results().handle(fiscalResult("document.accepted", charge.chargeId, documentId));

    expect(await reload(charge)).toMatchObject({ invoiceStatus: "accepted", documentId });
  });

  it("un rechazo posterior no cambia una factura aceptada", async () => {
    const charge = await chargeOf(await workshop(), { invoiceStatus: "accepted" });

    await results().handle(fiscalResult("document.rejected", charge.chargeId));

    expect((await reload(charge)).invoiceStatus).toBe("accepted");
  });

  it("el resultado de un intento anterior no pisa el vigente", async () => {
    const charge = await chargeOf(await workshop(), {
      invoiceStatus: "requested",
      invoiceAttempt: 2,
    });

    await results().handle(fiscalResult("document.rejected", charge.chargeId));
    expect((await reload(charge)).invoiceStatus).toBe("requested");

    await results().handle(fiscalResult("document.accepted", `${charge.chargeId}:2`));
    expect((await reload(charge)).invoiceStatus).toBe("accepted");
  });

  it("request.invalid sin clave encuentra el cobro por el mensaje enviado", async () => {
    const charge = await chargeOf(await workshop());
    await request(charge);
    const [sent] = await outboxOf(charge.tenantId);

    await results().handle(
      message("request.invalid", {
        requestId: sent.messageId,
        requestType: null,
        idempotencyKey: null,
        code: "INVALID_REQUEST",
        message: "texto",
      }),
    );

    expect((await reload(charge)).invoiceStatus).toBe("rejected");
    expect((await outboxOf(charge.tenantId))[0]).toMatchObject({
      status: "failed",
      lastError: "INVALID_REQUEST",
    });
  });

  it.each(["IDEMPOTENCY_CONFLICT", "PAYMENT_MISMATCH", "PRODUCT_INACTIVE", "NOT_FOUND"])(
    "request.invalid %s no se reintenta con otra clave",
    async (code) => {
      const logged = vi.spyOn(logger, "error");
      const charge = await chargeOf(await workshop());
      await request(charge);
      const [sent] = await outboxOf(charge.tenantId);

      await results().handle(
        message("request.invalid", {
          requestId: sent.messageId,
          idempotencyKey: charge.chargeId,
          code,
        }),
      );
      await retry(charge.tenantId);

      expect(await reload(charge)).toMatchObject({
        invoiceStatus: "requested",
        invoiceAttempt: 1,
      });
      expect(await outboxOf(charge.tenantId)).toHaveLength(1);
      expect(logged).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          chargeId: charge.chargeId,
          idempotencyKey: charge.chargeId,
          code,
        }),
      );
      logged.mockRestore();
    },
  );

  it("request.invalid INVALID_FISCAL_DATA permite reintentar", async () => {
    const charge = await chargeOf(await workshop(), { invoiceStatus: "requested" });

    await results().handle(
      message("request.invalid", {
        requestId: null,
        idempotencyKey: charge.chargeId,
        code: "INVALID_FISCAL_DATA",
      }),
    );

    expect((await reload(charge)).invoiceStatus).toBe("rejected");
  });

  it("request.invalid sin requestId ni clave avisa que no identifica el cobro", async () => {
    const warned = vi.spyOn(logger, "warn");

    await results().handle(
      message("request.invalid", {
        requestId: null,
        idempotencyKey: null,
        code: "INVALID_REQUEST",
      }),
    );

    expect(warned).toHaveBeenCalledWith(
      "No se pudo identificar el cobro de una solicitud rechazada",
      expect.objectContaining({ code: "INVALID_REQUEST" }),
    );
    warned.mockRestore();
  });

  it.each([randomUUID(), "otra-clave"])("cobro desconocido (%s): avisa y confirma", async (key) => {
    const warned = vi.spyOn(logger, "warn");

    await expect(
      results().handle(fiscalResult("document.accepted", key)),
    ).resolves.toBeUndefined();

    expect(warned).toHaveBeenCalled();
    warned.mockRestore();
  });
});
