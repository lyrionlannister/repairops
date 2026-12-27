import { logger } from "../../../core/logging/logger.js";
import { singleton, inject } from "tsyringe";
import { randomBytes } from "node:crypto";
import { Repository } from "typeorm";
import { TenantN8nTokenDao } from "../daos/tenant-n8n-token.dao.js";
import { hashN8nToken, safeEqual } from "../utils/safe-equal.js";
import { env, n8nLegacyGlobalTokenEnabled } from "../../../core/config/env.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { UUID } from "../../../core/http/public-id/public-id-metadata.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { getCurrentTenantId, getRequestActor } from "../../../core/tenancy/tenant-context.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";

// El token de importación vive lo que dura procesar un archivo (el staging
// de Redis expira mucho antes); vencido, deja de servir aunque nadie lo revoque.
export const N8N_IMPORT_TOKEN_MAX_AGE_MS = 2 * 60 * 60 * 1000;

export interface N8nTokenResolution {
  tenantId: string;
  // true si entró por el secreto global legacy (solo con la bandera
  // explícita encendida): el middleware lo deja en el log para saber cuándo
  // ya se puede apagar la ventana de migración.
  legacy: boolean;
}

export interface N8nWorkflowTokenStatus {
  hasActiveToken: boolean;
  createdAt: Date | null;
  lastUsedAt: Date | null;
}

// Tokens internos de n8n por tenant (OWASP M1). El tenant SIEMPRE se deriva
// del token presentado; el header X-Tenant-Public-Id queda solo como chequeo
// cruzado (si viene y no coincide, 401) y como vía del modo legacy, donde el
// secreto global no identifica taller.
@singleton()
export class N8nTenantTokenService {
  constructor(
    private tokenDao: TenantN8nTokenDao,
    @inject(repositoryToken(Tenant)) private tenantRepository: Repository<Tenant>,
    private auditLogService: AuditLogService,
  ) {}

  // Resuelve el token del header X-Internal-Token al tenant dueño, o null.
  // `tenantPublicIdHeader` es el chequeo cruzado opcional.
  async resolveTenant(
    presentedToken: string | undefined,
    tenantPublicIdHeader: string | undefined,
  ): Promise<N8nTokenResolution | null> {
    if (!presentedToken) return null;

    const presentedHash = hashN8nToken(presentedToken);
    const row = await this.tokenDao.findByTokenHash(presentedHash);
    if (row) {
      // La búsqueda ya fue por hash exacto; la comparación en tiempo
      // constante deja el criterio explícito y cubre cualquier cambio
      // futuro de la búsqueda (OWASP M1 pedía timingSafeEqual).
      if (!safeEqual(presentedHash, row.tokenHash)) return null;
      if (row.revokedAt !== null) return null;
      if (row.expiresAt !== null && row.expiresAt.getTime() <= Date.now()) return null;
      if (tenantPublicIdHeader) {
        const headerTenantId = await this.resolveTenantPublicId(tenantPublicIdHeader);
        if (headerTenantId !== row.tenantId) return null;
      }
      // Best-effort: que falle el touch no debe tumbar la llamada de n8n.
      void this.tokenDao.touchLastUsed(row.id).catch((error) => logger.warn("No se pudo registrar el uso del token de n8n", error));
      return { tenantId: row.tenantId, legacy: false };
    }

    // Ventana de migración: el secreto global solo vale con la bandera
    // explícita encendida (apagada por defecto, producción incluida) y
    // exige el header de tenant como antes, porque no identifica taller.
    if (n8nLegacyGlobalTokenEnabled()) {
      const expected = env("N8N_INTERNAL_TOKEN");
      if (expected && safeEqual(presentedToken, expected) && tenantPublicIdHeader) {
        const tenantId = await this.resolveTenantPublicId(tenantPublicIdHeader);
        if (tenantId) return { tenantId, legacy: true };
      }
    }
    return null;
  }

  // Genera (o rota) el token estable de workflows del tenant en contexto.
  // Solo owner o platform-admin: el token lee datos del taller sin JWT, así
  // que delegar local.manage no alcanza para emitirlo. El valor en claro se
  // devuelve una sola vez; en base queda el hash.
  async rotateWorkflowTokenForCurrentTenant(): Promise<{ token: string }> {
    const actor = getRequestActor();
    if (!actor || (!actor.isOwner && !actor.isPlatformAdmin)) {
      throw new BusinessError("Solo el Administrador puede generar el token de n8n", 403);
    }
    return this.rotateWorkflowToken(getCurrentTenantId(), actor.userId);
  }

  // Rotación por el platform-admin para un taller concreto (p. ej. al
  // provisionar sus workflows): el tenant viene por public_id en la ruta y
  // el permiso platform.* ya lo exigió la ruta.
  async rotateWorkflowTokenForTenant(
    tenantPublicId: string,
  ): Promise<{ token: string; tenantPublicId: string }> {
    const tenantId = await this.resolveTenantPublicId(tenantPublicId);
    if (!tenantId) throw new BusinessError("Taller no encontrado", 404);
    const actor = getRequestActor();
    const { token } = await this.rotateWorkflowToken(tenantId, actor?.userId ?? null);
    return { token, tenantPublicId };
  }

  async workflowTokenStatusForCurrentTenant(): Promise<N8nWorkflowTokenStatus> {
    const row = await this.tokenDao.findActiveWorkflowToken(getCurrentTenantId());
    return {
      hasActiveToken: row !== null,
      createdAt: row?.createdAt ?? null,
      lastUsedAt: row?.lastUsedAt ?? null,
    };
  }

  // Token efímero para el trigger de import-staging: el token estable no se
  // puede recuperar desde su hash para mandarlo en el formulario, así que
  // cada importación emite el suyo, atado al tenant y con vencimiento corto.
  async issueImportToken(tenantId: string): Promise<string> {
    const token = this.generateToken();
    await this.tokenDao.create({
      tenantId,
      tokenHash: hashN8nToken(token),
      purpose: "import",
      expiresAt: new Date(Date.now() + N8N_IMPORT_TOKEN_MAX_AGE_MS),
      revokedAt: null,
      lastUsedAt: null,
      createdByUserId: getRequestActor()?.userId ?? null,
    });
    return token;
  }

  private async rotateWorkflowToken(
    tenantId: string,
    createdByUserId: string | null,
  ): Promise<{ token: string }> {
    const token = this.generateToken();
    // Primero el nuevo, después revocar los anteriores: si la creación
    // falla, el token vigente sigue sirviendo.
    const created = await this.tokenDao.create({
      tenantId,
      tokenHash: hashN8nToken(token),
      purpose: "workflow",
      expiresAt: null,
      revokedAt: null,
      lastUsedAt: null,
      createdByUserId,
    });
    await this.tokenDao.revokeActiveForTenantExcept(tenantId, "workflow", created.id);
    await this.auditLogService.record({
      tenantId,
      userId: createdByUserId,
      action: AUDIT_ACTIONS.N8N_TOKEN_ROTATED,
      entity: "tenant_n8n_token",
      entityId: created.publicId,
    });
    return { token };
  }

  private generateToken(): string {
    // Prefijo reconocible en logs/configs de n8n sin revelar el tenant.
    return `ro_n8n_${randomBytes(32).toString("hex")}`;
  }

  private async resolveTenantPublicId(publicId: string): Promise<string | null> {
    if (!UUID.test(publicId)) return null;
    const tenant = await this.tenantRepository.findOneBy({ publicId });
    return tenant?.id ?? null;
  }
}
