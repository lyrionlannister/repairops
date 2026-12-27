import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getCurrentTenantId } from "../../../src/core/tenancy/tenant-context.js";
import { createN8nPublicRouter } from "../../../src/messaging/n8n/n8n-public.routes.js";
import {
  TENANT_PUBLIC_ID_HEADER,
  createRequireN8nTenantToken,
} from "../../../src/messaging/n8n/n8n-auth.middleware.js";
import { N8nTenantTokenService } from "../../../src/messaging/n8n/services/n8n-tenant-token.service.js";
import { hashN8nToken } from "../../../src/messaging/n8n/utils/safe-equal.js";
import type { TenantN8nTokenDao } from "../../../src/messaging/n8n/daos/tenant-n8n-token.dao.js";
import type { Repository } from "typeorm";
import type { Tenant } from "../../../src/core/tenancy/entities/tenant.entity.js";
import type { AuditLogService } from "../../../src/core/audit/services/audit-log.service.js";
import type { MessageTemplateDao } from "../../../src/messaging/message-templates/daos/message-template.dao.js";
import type { PriceListDao } from "../../../src/commerce/price-list/daos/price-list.dao.js";
import type { RepairNoteDao } from "../../../src/commerce/repair-notes/daos/repair-note.dao.js";
import type { RepairNoteDeviceDao } from "../../../src/commerce/repair-notes/daos/repair-note-device.dao.js";

// OWASP M1: el tenant se deriva del token interno POR TENANT, no del
// header ni de la URL. El header X-Tenant-Public-Id solo es chequeo cruzado.
const INTERNAL_TOKEN = "ro_n8n_token-del-taller";
const TENANT_PUBLIC_ID = "11111111-1111-4111-8111-111111111111";
const TENANT_INTERNAL_ID = "42";

let capturedTenantId: string | null = null;

const messageTemplateDao = {
  findByKey: vi.fn().mockImplementation((key: string) => {
    capturedTenantId = getCurrentTenantId();
    return Promise.resolve(key === "saludo" ? { key: "saludo", text: "Hola {{nombre}}" } : null);
  }),
} as unknown as MessageTemplateDao;

const priceListDao = {
  searchByModel: vi
    .fn()
    .mockResolvedValue([
      { brand: "Samsung", model: "A52", price: "1500.00", supplier: { name: "Proveedor Uno" } },
    ]),
} as unknown as PriceListDao;

const repairNoteDao = {
  findByControlNumber: vi.fn().mockImplementation((controlNumber: number) => {
    if (controlNumber !== 123) return Promise.resolve(null);
    const deliveryDate = new Date();
    deliveryDate.setDate(deliveryDate.getDate() - 10);
    return Promise.resolve({
      id: "note-1",
      hasWarranty: true,
      hasExtendedWarranty: false,
      extendedWarrantyDays: null,
      deliveryDate,
      customerName: "Ana",
    });
  }),
} as unknown as RepairNoteDao;

const repairNoteDeviceDao = {
  findByRepairNoteIds: vi
    .fn()
    .mockResolvedValue([
      { brand: "Samsung", model: "A52", reportedFailure: "Pantalla rota", deviceOff: false },
    ]),
} as unknown as RepairNoteDeviceDao;

describe("n8n public routes: tenant derivado del token, no del header", () => {
  let app: express.Express;

  beforeAll(() => {
    const tokenDao = {
      findByTokenHash: vi.fn(async (hash: string) =>
        hash === hashN8nToken(INTERNAL_TOKEN)
          ? {
              id: "1",
              tenantId: TENANT_INTERNAL_ID,
              tokenHash: hash,
              purpose: "workflow",
              expiresAt: null,
              revokedAt: null,
            }
          : null,
      ),
      touchLastUsed: vi.fn().mockResolvedValue(undefined),
    } as unknown as TenantN8nTokenDao;
    const tenantRepository = {
      findOneBy: vi.fn(async ({ publicId }: { publicId: string }) =>
        publicId === TENANT_PUBLIC_ID
          ? { id: TENANT_INTERNAL_ID, publicId }
          : { id: "99", publicId },
      ),
    } as unknown as Repository<Tenant>;
    const tokenService = new N8nTenantTokenService(tokenDao, tenantRepository, {
      record: vi.fn(),
    } as unknown as AuditLogService);
    app = express();
    app.use(express.json());
    app.use(
      "/n8n",
      createN8nPublicRouter(
        messageTemplateDao,
        priceListDao,
        repairNoteDao,
        repairNoteDeviceDao,
        createRequireN8nTenantToken(tokenService),
      ),
    );
  });

  afterEach(() => {
    capturedTenantId = null;
    vi.clearAllMocks();
  });

  const authed = (req: request.Test) =>
    req.set("X-Internal-Token", INTERNAL_TOKEN).set(TENANT_PUBLIC_ID_HEADER, TENANT_PUBLIC_ID);

  it("sin token rechaza con 401", async () => {
    const res = await request(app)
      .get("/n8n/message-templates/saludo")
      .set(TENANT_PUBLIC_ID_HEADER, TENANT_PUBLIC_ID);
    expect(res.status).toBe(401);
    expect(messageTemplateDao.findByKey).not.toHaveBeenCalled();
  });

  it("con el token del taller y sin header entra: el tenant sale del token", async () => {
    const res = await request(app)
      .get("/n8n/message-templates/saludo")
      .set("X-Internal-Token", INTERNAL_TOKEN);
    expect(res.status).toBe(200);
    expect(capturedTenantId).toBe(TENANT_INTERNAL_ID);
  });

  it("el secreto global viejo sin bandera legacy rechaza con 401", async () => {
    process.env.N8N_INTERNAL_TOKEN = "secreto-global-viejo";
    try {
      const res = await request(app)
        .get("/n8n/message-templates/saludo")
        .set("X-Internal-Token", "secreto-global-viejo")
        .set(TENANT_PUBLIC_ID_HEADER, TENANT_PUBLIC_ID);
      expect(res.status).toBe(401);
      expect(messageTemplateDao.findByKey).not.toHaveBeenCalled();
    } finally {
      delete process.env.N8N_INTERNAL_TOKEN;
    }
  });

  it("con token de un taller y header de otro rechaza con 401", async () => {
    const res = await request(app)
      .get("/n8n/message-templates/saludo")
      .set("X-Internal-Token", INTERNAL_TOKEN)
      .set(TENANT_PUBLIC_ID_HEADER, "22222222-2222-4222-8222-222222222222");
    expect(res.status).toBe(401);
    expect(messageTemplateDao.findByKey).not.toHaveBeenCalled();
  });

  it("con header de tenant que no es uuid rechaza con 401", async () => {
    const res = await request(app)
      .get("/n8n/message-templates/saludo")
      .set("X-Internal-Token", INTERNAL_TOKEN)
      .set(TENANT_PUBLIC_ID_HEADER, "42");
    expect(res.status).toBe(401);
    expect(messageTemplateDao.findByKey).not.toHaveBeenCalled();
  });

  it("con token y header coincidente resuelve el template y deja el tenant en contexto", async () => {
    const res = await authed(request(app).get("/n8n/message-templates/saludo"));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ key: "saludo", text: "Hola {{nombre}}" });
    expect(capturedTenantId).toBe(TENANT_INTERNAL_ID);
  });

  it("la ruta vieja con :tenantId ya no existe (404)", async () => {
    const res = await authed(request(app).get("/n8n/42/message-templates/saludo"));
    expect(res.status).toBe(404);
  });

  it("GET /products/search exige el parámetro model", async () => {
    const res = await authed(request(app).get("/n8n/products/search"));
    expect(res.status).toBe(400);
  });

  it("GET /products/search devuelve los productos del tenant del token", async () => {
    const res = await authed(request(app).get("/n8n/products/search").query({ model: "A52" }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { brand: "Samsung", model: "A52", price: 1500, priceAmount: "1500.00", supplier: "Proveedor Uno" },
    ]);
  });

  it("GET /repair-notes/:controlNumber con número inválido responde 400", async () => {
    const res = await authed(request(app).get("/n8n/repair-notes/abc"));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Número de nota inválido", exists: false });
  });

  it("GET /repair-notes/:controlNumber inexistente responde exists:false", async () => {
    const res = await authed(request(app).get("/n8n/repair-notes/999"));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ exists: false });
  });

  it("GET /repair-notes/:controlNumber existente responde con garantía vigente", async () => {
    const res = await authed(request(app).get("/n8n/repair-notes/123"));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      exists: true,
      hasWarranty: true,
      isInWarrantyRange: true,
      customerName: "Ana",
      brand: "Samsung",
      model: "A52",
    });
  });
});
