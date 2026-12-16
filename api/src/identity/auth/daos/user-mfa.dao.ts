import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { UserMfa } from "../entities/user-mfa.entity.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";

@singleton()
export class UserMfaDao extends TenantScopedDao<UserMfa> {
  constructor(@inject(repositoryToken(UserMfa)) repository: Repository<UserMfa>) {
    super(repository);
  }

  async findByUserId(userId: string): Promise<UserMfa | null> {
    return this.findOne({ userId });
  }

  // save() sobre la entidad cargada: update() parcial no garantiza que el
  // transformer de cifrado se aplique a secret/pendingSecret.
  async save(mfa: UserMfa): Promise<UserMfa> {
    return this.repository.save(mfa);
  }

  // Para el listado de usuarios del taller (quién tiene MFA) sin N+1.
  async findEnrolledUserIds(): Promise<Set<string>> {
    const rows = await this.scoped("mfa")
      .select("mfa.userId", "userId")
      .andWhere("mfa.enrolledAt IS NOT NULL")
      .getRawMany<{ userId: string }>();
    return new Set(rows.map((row) => String(row.userId)));
  }
}
