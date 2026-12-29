import { randomUUID } from "node:crypto";
import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { idempotencyKeyReused } from "../../../core/database/run-idempotent.js";
import { allowSystemScope } from "../../../core/tenancy/tenant-context.js";
import { BillingOutbox, type OutboxTarget } from "../entities/billing-outbox.entity.js";

export interface OutboxMessage {
  target: OutboxTarget;
  type: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  /** Huella de lo que pidió quien origina el mensaje. */
  requestHash: string;
}

@singleton()
export class BillingOutboxDao extends TenantScopedDao<BillingOutbox> {
  constructor(@inject(repositoryToken(BillingOutbox)) repository: Repository<BillingOutbox>) {
    super(repository);
  }

  /**
   * Deja un mensaje del taller activo pendiente de publicar. Repetir `(target,
   * idempotencyKey)` con la misma huella devuelve la fila ya creada. Usa `ON CONFLICT DO
   * NOTHING`, así que no aborta la transacción en curso.
   *
   * @throws {BusinessError} `IDEMPOTENCY_KEY_REUSED` si la clave ya se usó con otra huella o
   * por otro taller.
   */
  async enqueue(message: OutboxMessage): Promise<BillingOutbox> {
    const { target, idempotencyKey } = message;
    await this.repository
      .createQueryBuilder()
      .insert()
      .values({
        ...message,
        tenantId: this.currentTenantId(),
        messageId: randomUUID(),
      } as object)
      .orIgnore()
      .execute();
    const stored = await this.scoped()
      .andWhere("entity.target = :target AND entity.idempotencyKey = :idempotencyKey", {
        target,
        idempotencyKey,
      })
      .getOne();
    if (!stored || stored.requestHash !== message.requestHash) throw idempotencyKeyReused();
    return stored;
  }

  /** Para resultados que citan el mensaje original y no traen taller. */
  async findByMessageIdAcrossTenants(messageId: string): Promise<BillingOutbox | null> {
    return allowSystemScope(() => this.repository.findOneBy({ messageId }));
  }
}
