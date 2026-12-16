import { IsNull, Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { UserMfaRecoveryCode } from "../entities/user-mfa-recovery-code.entity.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";

@singleton()
export class UserMfaRecoveryCodeDao extends TenantScopedDao<UserMfaRecoveryCode> {
  constructor(
    @inject(repositoryToken(UserMfaRecoveryCode)) repository: Repository<UserMfaRecoveryCode>,
  ) {
    super(repository);
  }

  async replaceForUser(userId: string, codeHashes: string[]): Promise<void> {
    await this.deleteForUser(userId);
    for (const codeHash of codeHashes) {
      await this.create({ userId, codeHash, usedAt: null });
    }
  }

  async deleteForUser(userId: string): Promise<void> {
    await this.repository.delete({ tenantId: this.currentTenantId(), userId });
  }

  // Consumo atómico de un solo uso: solo la petición que logra marcar
  // used_at gana; un reuso (o una carrera) devuelve false.
  async consume(userId: string, codeHash: string): Promise<boolean> {
    const result = await this.repository.update(
      { tenantId: this.currentTenantId(), userId, codeHash, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  async countUnused(userId: string): Promise<number> {
    return this.repository.count({
      where: { tenantId: this.currentTenantId(), userId, usedAt: IsNull() },
    });
  }
}
