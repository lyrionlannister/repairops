import { IsNull, Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { EmailVerificationToken } from "../entities/email-verification-token.entity.js";
import { BaseDao } from "../../../core/daos/base.dao.js";

@singleton()
export class EmailVerificationTokenDao extends BaseDao<EmailVerificationToken> {
  constructor(
    @inject(repositoryToken(EmailVerificationToken)) repository: Repository<EmailVerificationToken>,
  ) {
    super(repository);
  }

  // Código pendiente vigente del usuario (OWASP M4: la búsqueda es por
  // usuario, nunca por el código solo). El más reciente: al reenviar se
  // invalidan los anteriores, pero si quedara más de uno manda el último.
  async findPendingForUser(
    userId: string,
    tenantId: string,
  ): Promise<EmailVerificationToken | null> {
    return this.repository.findOne({
      where: { userId, tenantId, consumedAt: IsNull() },
      order: { createdAt: "DESC" },
    });
  }

  // Consume el código por id: el UPDATE atómico es lo que impide que el
  // mismo código se use dos veces a la vez (no reutilizable).
  async consume(id: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(EmailVerificationToken)
      .set({ consumedAt: () => "CURRENT_TIMESTAMP" })
      .where("id = :id AND consumed_at IS NULL AND expires_at > CURRENT_TIMESTAMP", { id })
      .execute();
    return (result.affected ?? 0) > 0;
  }

  // Registra un intento fallido de forma atómica y quema el código al
  // llegar al máximo (OWASP M4). Devuelve los intentos tras el fallo, o
  // null si el código ya no estaba pendiente.
  async registerFailedAttempt(id: string, maxAttempts: number): Promise<number | null> {
    const rows = await this.repository.query<Array<{ attempts: number }>>(
      `UPDATE email_verification_tokens
          SET attempts = attempts + 1,
              consumed_at = CASE WHEN attempts + 1 >= $2 THEN CURRENT_TIMESTAMP ELSE consumed_at END
        WHERE id = $1 AND consumed_at IS NULL
        RETURNING attempts`,
      [id, maxAttempts],
    );
    return rows[0]?.attempts ?? null;
  }

  // Antes de reenviar un correo de verificación nuevo, invalida los códigos
  // pendientes anteriores -- si el usuario tiene varios correos en la bandeja,
  // solo el último sirve.
  async invalidatePendingForUser(userId: string, tenantId: string): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update(EmailVerificationToken)
      .set({ consumedAt: () => "CURRENT_TIMESTAMP" })
      .where("user_id = :userId AND tenant_id = :tenantId AND consumed_at IS NULL", {
        userId,
        tenantId,
      })
      .execute();
  }
}
