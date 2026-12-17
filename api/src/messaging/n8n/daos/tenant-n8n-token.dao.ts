import { IsNull, Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantN8nToken, type TenantN8nTokenPurpose } from "../entities/tenant-n8n-token.entity.js";
import { BaseDao } from "../../../core/daos/base.dao.js";

// Sin tenant en contexto al resolver (n8n llega solo con el token, sin JWT):
// el token ES la credencial que identifica al tenant, así que este Dao no
// extiende TenantScopedDao -- mismo criterio que RefreshTokenDao.
@singleton()
export class TenantN8nTokenDao extends BaseDao<TenantN8nToken> {
  constructor(@inject(repositoryToken(TenantN8nToken)) repository: Repository<TenantN8nToken>) {
    super(repository);
  }

  async findByTokenHash(tokenHash: string): Promise<TenantN8nToken | null> {
    return this.repository.findOneBy({ tokenHash });
  }

  // Revoca los tokens activos de un propósito del tenant salvo el recién
  // creado (rotación del token de workflows: el anterior deja de servir en
  // el acto). No toca los de importación en curso.
  async revokeActiveForTenantExcept(
    tenantId: string,
    purpose: TenantN8nTokenPurpose,
    exceptId: string,
  ): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update(TenantN8nToken)
      .set({ revokedAt: () => "CURRENT_TIMESTAMP" })
      .where(
        "tenant_id = :tenantId AND purpose = :purpose AND revoked_at IS NULL AND id <> :exceptId",
        { tenantId, purpose, exceptId },
      )
      .execute();
  }

  async findActiveWorkflowToken(tenantId: string): Promise<TenantN8nToken | null> {
    return this.repository.findOne({
      where: { tenantId, purpose: "workflow", revokedAt: IsNull() },
      order: { createdAt: "DESC" },
    });
  }

  async touchLastUsed(id: string): Promise<void> {
    await this.repository.update({ id }, { lastUsedAt: new Date() });
  }
}
