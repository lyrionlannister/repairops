import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  TENANT_PUBLIC_ID_HEADER,
  createRequireN8nTenantToken,
} from "../../../../src/messaging/n8n/n8n-auth.middleware.js";
import { N8nTenantTokenService } from "../../../../src/messaging/n8n/services/n8n-tenant-token.service.js";
import { hashN8nToken } from "../../../../src/messaging/n8n/utils/safe-equal.js";
import type { TenantN8nTokenDao } from "../../../../src/messaging/n8n/daos/tenant-n8n-token.dao.js";
import type { Repository } from "typeorm";
import type { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import type { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import { ImportStagingController } from "../../../../src/app_platform/import-staging/controllers/import-staging.controller.js";
import { createImportStagingRouter } from "../../../../src/app_platform/import-staging/routes/import-staging.routes.js";
import type { ImportStagingService } from "../../../../src/app_platform/import-staging/services/import-staging.service.js";

// /callback y /progress son llamadas de n8n sin JWT: mismo gate que
// /api/v1/n8n/* (token interno por tenant, OWASP M1). El tenant se deriva
// del token; el header X-Tenant-Public-Id solo es chequeo cruzado y el
// tenantId del body nunca se confía solo.
const INTERNAL_TOKEN = "ro_n8n_token-del-taller";
const TENANT_PUBLIC_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_TENANT_PUBLIC_ID = "22222222-2222-4222-8222-222222222222";
const TENANT_INTERNAL_ID = "42";

const service = {
  applyCallback: vi.fn().mockResolvedValue(undefined),
  applyProgress: vi.fn().mockResolvedValue(undefined),
} as unknown as ImportStagingService;

describe("import-staging routes: /callback y /progress exigen el token del tenant", () => {
  let app: express.Express;

  beforeAll(() => {
    const tokenDao = {
      findByTokenHash: vi.fn(async (hash: string) =>
        hash === hashN8nToken(INTERNAL_TOKEN)
          ? {
              id: "1",
              tenantId: TENANT_INTERNAL_ID,
              tokenHash: hash,
              purpose: "import",
              expiresAt: new Date(Date.now() + 3_600_000),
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
          : publicId === OTHER_TENANT_PUBLIC_ID
            ? { id: "99", publicId }
            : null,
      ),
    } as unknown as Repository<Tenant>;
    const tokenService = new N8nTenantTokenService(tokenDao, tenantRepository, {
      record: vi.fn(),
    } as unknown as AuditLogService);
    app = express();
    app.use(express.json());
    app.use(
      "/import-staging",
      createImportStagingRouter(
        new ImportStagingController(service, tokenService),
        createRequireN8nTenantToken(tokenService),
      ),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const callbackBody = (tenantId = TENANT_INTERNAL_ID) => ({
    tenantId,
    importId: "imp-1",
    rows: [{ brand: "Samsung", model: "A52", price: 1500 }],
  });
  const progressBody = (tenantId = TENANT_INTERNAL_ID) => ({
    tenantId,
    importId: "imp-1",
    chunksTotal: 3,
    itemsInChunk: 5,
  });
  const withSecret = (req: request.Test) => req.set("X-Internal-Token", INTERNAL_TOKEN);
  const withTenant = (req: request.Test) => req.set(TENANT_PUBLIC_ID_HEADER, TENANT_PUBLIC_ID);

  it("POST /callback sin secreto rechaza con 401", async () => {
    const res = await withTenant(request(app).post("/import-staging/callback")).send(
      callbackBody(),
    );
    expect(res.status).toBe(401);
    expect(service.applyCallback).not.toHaveBeenCalled();
  });

  it("POST /callback con el token del tenant y sin header aplica (el tenant sale del token)", async () => {
    const res = await withSecret(request(app).post("/import-staging/callback")).send(
      callbackBody(),
    );
    expect(res.status).toBe(200);
    expect(service.applyCallback).toHaveBeenCalledWith(TENANT_INTERNAL_ID, "imp-1", {
      rows: [{ brand: "Samsung", model: "A52", price: 1500 }],
    });
  });

  it("POST /callback con token de un taller y header de otro rechaza con 401", async () => {
    const res = await withSecret(
      request(app)
        .post("/import-staging/callback")
        .set(TENANT_PUBLIC_ID_HEADER, OTHER_TENANT_PUBLIC_ID),
    ).send(callbackBody());
    expect(res.status).toBe(401);
    expect(service.applyCallback).not.toHaveBeenCalled();
  });

  it("POST /callback con tenantId del body distinto al del header rechaza con 401", async () => {
    const res = await withSecret(withTenant(request(app).post("/import-staging/callback"))).send(
      callbackBody("99"),
    );
    expect(res.status).toBe(401);
    expect(service.applyCallback).not.toHaveBeenCalled();
  });

  it("POST /callback con secreto y tenant válido aplica el callback con el id interno", async () => {
    const res = await withSecret(withTenant(request(app).post("/import-staging/callback"))).send(
      callbackBody(),
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(service.applyCallback).toHaveBeenCalledWith(TENANT_INTERNAL_ID, "imp-1", {
      rows: [{ brand: "Samsung", model: "A52", price: 1500 }],
    });
  });

  it("POST /callback con error aplica el error al staging del tenant", async () => {
    const res = await withSecret(withTenant(request(app).post("/import-staging/callback"))).send({
      tenantId: TENANT_INTERNAL_ID,
      importId: "imp-1",
      error: "El archivo no se pudo leer",
    });
    expect(res.status).toBe(200);
    expect(service.applyCallback).toHaveBeenCalledWith(TENANT_INTERNAL_ID, "imp-1", {
      error: "El archivo no se pudo leer",
    });
  });

  it("POST /progress sin secreto rechaza con 401", async () => {
    const res = await withTenant(request(app).post("/import-staging/progress")).send(
      progressBody(),
    );
    expect(res.status).toBe(401);
    expect(service.applyProgress).not.toHaveBeenCalled();
  });

  it("POST /progress con token de un taller y header de otro rechaza con 401", async () => {
    const res = await withSecret(
      request(app)
        .post("/import-staging/progress")
        .set(TENANT_PUBLIC_ID_HEADER, OTHER_TENANT_PUBLIC_ID),
    ).send(progressBody());
    expect(res.status).toBe(401);
    expect(service.applyProgress).not.toHaveBeenCalled();
  });

  it("POST /progress con tenantId del body distinto al del header rechaza con 401", async () => {
    const res = await withSecret(withTenant(request(app).post("/import-staging/progress"))).send(
      progressBody("99"),
    );
    expect(res.status).toBe(401);
    expect(service.applyProgress).not.toHaveBeenCalled();
  });

  it("POST /progress con secreto y tenant válido aplica el progreso", async () => {
    const res = await withSecret(withTenant(request(app).post("/import-staging/progress"))).send(
      progressBody(),
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(service.applyProgress).toHaveBeenCalledWith(TENANT_INTERNAL_ID, "imp-1", 3, 5);
  });
});
