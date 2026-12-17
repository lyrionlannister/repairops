import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { N8nTenantTokenService } from "../../../src/messaging/n8n/services/n8n-tenant-token.service.js";
import { createRequireN8nTenantToken } from "../../../src/messaging/n8n/n8n-auth.middleware.js";
import { hashN8nToken, safeEqual } from "../../../src/messaging/n8n/utils/safe-equal.js";
import { getCurrentTenantId, runWithTenant } from "../../../src/core/tenancy/tenant-context.js";
import type { TenantN8nTokenDao } from "../../../src/messaging/n8n/daos/tenant-n8n-token.dao.js";
import type { TenantN8nToken } from "../../../src/messaging/n8n/entities/tenant-n8n-token.entity.js";
import type { Repository } from "typeorm";
import type { Tenant } from "../../../src/core/tenancy/entities/tenant.entity.js";
import type { AuditLogService } from "../../../src/core/audit/services/audit-log.service.js";

// OWASP M1: el tenant se deriva del token, no del header. Un token del
// taller A con header del B no lee B; el secreto global legacy solo entra
// con N8N_LEGACY_GLOBAL_TOKEN=true explícito (apagado por defecto).
const TENANT_A = "1";
const TENANT_B = "2";
const PUBLIC_A = "11111111-1111-4111-8111-111111111111";
const PUBLIC_B = "22222222-2222-4222-8222-222222222222";
const TOKEN_A = "ro_n8n_token-del-taller-a";

function makeRow(overrides: Partial<TenantN8nToken> = {}): TenantN8nToken {
  return {
    id: "10",
    publicId: "33333333-3333-4333-8333-333333333333",
    tenantId: TENANT_A,
    tokenHash: hashN8nToken(TOKEN_A),
    purpose: "workflow",
    expiresAt: null,
    revokedAt: null,
    lastUsedAt: null,
    createdByUserId: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function makeService(rows: TenantN8nToken[] = [makeRow()]) {
  const dao = {
    findByTokenHash: vi.fn(async (hash: string) => rows.find((r) => r.tokenHash === hash) ?? null),
    create: vi.fn(async (data: Partial<TenantN8nToken>) => makeRow({ id: "99", ...data })),
    revokeActiveForTenantExcept: vi.fn().mockResolvedValue(undefined),
    findActiveWorkflowToken: vi.fn().mockResolvedValue(rows[0] ?? null),
    touchLastUsed: vi.fn().mockResolvedValue(undefined),
  } as unknown as TenantN8nTokenDao;
  const tenantRepository = {
    findOneBy: vi.fn(async ({ publicId }: { publicId: string }) =>
      publicId === PUBLIC_A
        ? { id: TENANT_A, publicId }
        : publicId === PUBLIC_B
          ? { id: TENANT_B, publicId }
          : null,
    ),
  } as unknown as Repository<Tenant>;
  const audit = { record: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogService;
  return { service: new N8nTenantTokenService(dao, tenantRepository, audit), dao, audit };
}

afterEach(() => {
  delete process.env.N8N_LEGACY_GLOBAL_TOKEN;
  delete process.env.N8N_INTERNAL_TOKEN;
  delete process.env.NODE_ENV;
});

describe("N8nTenantTokenService.resolveTenant (OWASP M1)", () => {
  it("el token del taller A resuelve A sin header", async () => {
    const { service } = makeService();
    await expect(service.resolveTenant(TOKEN_A, undefined)).resolves.toEqual({
      tenantId: TENANT_A,
      legacy: false,
    });
  });

  it("el token del taller A con header del B no resuelve B (chequeo cruzado)", async () => {
    const { service } = makeService();
    await expect(service.resolveTenant(TOKEN_A, PUBLIC_B)).resolves.toBeNull();
    await expect(service.resolveTenant(TOKEN_A, PUBLIC_A)).resolves.toEqual({
      tenantId: TENANT_A,
      legacy: false,
    });
  });

  it("token desconocido, revocado o vencido no resuelve", async () => {
    const { service } = makeService();
    await expect(service.resolveTenant("ro_n8n_otro", PUBLIC_A)).resolves.toBeNull();
    await expect(service.resolveTenant(undefined, PUBLIC_A)).resolves.toBeNull();

    const revoked = makeService([makeRow({ revokedAt: new Date() })]).service;
    await expect(revoked.resolveTenant(TOKEN_A, undefined)).resolves.toBeNull();

    const expired = makeService([
      makeRow({ purpose: "import", expiresAt: new Date(Date.now() - 1000) }),
    ]).service;
    await expect(expired.resolveTenant(TOKEN_A, undefined)).resolves.toBeNull();
  });

  it("legacy apagado por defecto (también en producción): el secreto global no entra", async () => {
    process.env.N8N_INTERNAL_TOKEN = "secreto-global-viejo";
    process.env.NODE_ENV = "production";
    const { service } = makeService([]);
    await expect(service.resolveTenant("secreto-global-viejo", PUBLIC_A)).resolves.toBeNull();
  });

  it("legacy solo con la bandera explícita, exige header y marca legacy", async () => {
    process.env.N8N_INTERNAL_TOKEN = "secreto-global-viejo";
    process.env.N8N_LEGACY_GLOBAL_TOKEN = "true";
    const { service } = makeService([]);
    await expect(service.resolveTenant("secreto-global-viejo", undefined)).resolves.toBeNull();
    await expect(service.resolveTenant("secreto-global-viejo", PUBLIC_B)).resolves.toEqual({
      tenantId: TENANT_B,
      legacy: true,
    });
    await expect(service.resolveTenant("secreto-equivocado", PUBLIC_B)).resolves.toBeNull();
  });

  it("sin actor en contexto no se rota nada", async () => {
    const { service, dao, audit } = makeService();
    await expect(
      runWithTenant(TENANT_A, () => service.rotateWorkflowTokenForCurrentTenant()),
    ).rejects.toThrow("Solo el Administrador");
    expect(dao.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("el owner rota su token y el platform-admin el de un taller por public_id", async () => {
    const { service, dao, audit } = makeService();
    const actor = {
      userId: "7",
      roles: ["owner"],
      permissions: new Set<string>(),
      isOwner: true,
      isPlatformAdmin: false,
    };
    const { token } = await runWithTenant(
      TENANT_A,
      () => service.rotateWorkflowTokenForCurrentTenant(),
      null,
      actor,
    );
    expect(token).toMatch(/^ro_n8n_[0-9a-f]{64}$/);
    expect(dao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT_A,
        purpose: "workflow",
        tokenHash: hashN8nToken(token),
      }),
    );
    expect(dao.revokeActiveForTenantExcept).toHaveBeenCalledWith(TENANT_A, "workflow", "99");
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "n8n.token_rotated", tenantId: TENANT_A }),
    );

    const forTenant = await service.rotateWorkflowTokenForTenant(PUBLIC_B);
    expect(forTenant.tenantPublicId).toBe(PUBLIC_B);
    expect(dao.create).toHaveBeenLastCalledWith(expect.objectContaining({ tenantId: TENANT_B }));
    await expect(service.rotateWorkflowTokenForTenant(PUBLIC_A.replace("1", "9"))).rejects.toThrow(
      "Taller no encontrado",
    );
  });

  it("un no-owner no puede rotar el token de su taller", async () => {
    const { service, dao } = makeService();
    const actor = {
      userId: "8",
      roles: ["cashier"],
      permissions: new Set(["local.manage"]),
      isOwner: false,
      isPlatformAdmin: false,
    };
    await expect(
      runWithTenant(TENANT_A, () => service.rotateWorkflowTokenForCurrentTenant(), null, actor),
    ).rejects.toThrow("Solo el Administrador");
    expect(dao.create).not.toHaveBeenCalled();
  });

  it("issueImportToken emite un token efímero atado al tenant", async () => {
    const { service, dao } = makeService([]);
    const token = await service.issueImportToken(TENANT_B);
    expect(dao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: TENANT_B,
        purpose: "import",
        tokenHash: hashN8nToken(token),
        expiresAt: expect.any(Date),
      }),
    );
    const created = vi.mocked(dao.create).mock.calls[0][0];
    expect(created.expiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(created.expiresAt!.getTime()).toBeLessThanOrEqual(Date.now() + 2 * 60 * 60 * 1000);
  });
});

describe("safeEqual (comparación en tiempo constante)", () => {
  it("acepta iguales y rechaza distintos, también con largos distintos", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});

describe("createRequireN8nTenantToken (middleware)", () => {
  function makeApp() {
    const { service } = makeService();
    const app = express();
    app.get("/n8n/repair-notes/:n", createRequireN8nTenantToken(service), (_req, res) => {
      res.status(200).json({ tenantId: getCurrentTenantId() });
    });
    return app;
  }

  it("token de A con header de B: 401, no lee datos de B", async () => {
    const res = await request(makeApp())
      .get("/n8n/repair-notes/1")
      .set("X-Internal-Token", TOKEN_A)
      .set("X-Tenant-Public-Id", PUBLIC_B);
    expect(res.status).toBe(401);
  });

  it("token de A sin header (o con header de A) entra como A", async () => {
    const app = makeApp();
    const sinHeader = await request(app)
      .get("/n8n/repair-notes/1")
      .set("X-Internal-Token", TOKEN_A);
    expect(sinHeader.status).toBe(200);
    expect(sinHeader.body).toEqual({ tenantId: TENANT_A });

    const conHeader = await request(app)
      .get("/n8n/repair-notes/1")
      .set("X-Internal-Token", TOKEN_A)
      .set("X-Tenant-Public-Id", PUBLIC_A);
    expect(conHeader.status).toBe(200);
    expect(conHeader.body).toEqual({ tenantId: TENANT_A });
  });

  it("sin token: 401", async () => {
    const res = await request(makeApp()).get("/n8n/repair-notes/1");
    expect(res.status).toBe(401);
  });
});
