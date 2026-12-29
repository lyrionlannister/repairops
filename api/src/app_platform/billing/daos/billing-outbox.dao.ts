import { randomUUID } from "node:crypto";
import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { idempotencyKeyReused } from "../../../core/database/run-idempotent.js";
import { allowSystemScope } from "../../../core/tenancy/tenant-context.js";
import {
  BillingOutbox,
  type OutboxStatus,
  type OutboxTarget,
} from "../entities/billing-outbox.entity.js";

export interface OutboxMessage {
  target: OutboxTarget;
  type: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  /** Huella de lo que pidió quien origina el mensaje. */
  requestHash: string;
}

const MAX_KEY_LENGTH = 200;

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
   * @throws {Error} Si la clave supera los 200 caracteres que admite el destino.
   */
  async enqueue(message: OutboxMessage): Promise<BillingOutbox> {
    const { target, idempotencyKey } = message;
    if (idempotencyKey.length > MAX_KEY_LENGTH) {
      throw new Error(`La clave de idempotencia supera los ${MAX_KEY_LENGTH} caracteres`);
    }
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

  /**
   * Devuelve a pendiente un mensaje `failed` del taller activo con un contenido nuevo y otro
   * `message_id`. En cualquier otro estado no cambia nada.
   */
  async requeueFailed(id: string, payload: Record<string, unknown>): Promise<void> {
    await this.repository.update({ id, tenantId: this.currentTenantId(), status: "failed" }, {
      payload,
      messageId: randomUUID(),
      status: "pending",
      attempts: 0,
      lastError: null,
      resolvedAt: null,
    } as object);
  }

  /** Para resultados que citan el mensaje original y no traen taller. */
  async findByMessageIdAcrossTenants(messageId: string): Promise<BillingOutbox | null> {
    return allowSystemScope(() => this.repository.findOneBy({ messageId }));
  }

  /** Pendientes de todos los talleres hacia un destino, en orden de creación. */
  async findPendingAcrossTenants(target: OutboxTarget, limit: number): Promise<BillingOutbox[]> {
    return allowSystemScope(() =>
      this.repository.find({
        where: { target, status: "pending" },
        order: { id: "ASC" },
        take: limit,
      }),
    );
  }

  /** Solo cambia una fila pendiente. */
  async markSentAcrossTenants(id: string): Promise<void> {
    await allowSystemScope(() =>
      this.repository.update({ id, status: "pending" }, { status: "sent" }),
    );
  }

  /**
   * Suma un intento fallido a una fila pendiente, en una sola sentencia, y la marca `failed`
   * al llegar a `maxAttempts`.
   *
   * @returns El estado en que queda, o `null` si la fila ya no estaba pendiente.
   */
  async recordFailureAcrossTenants(
    id: string,
    reason: string,
    maxAttempts: number,
  ): Promise<OutboxStatus | null> {
    const result = await allowSystemScope(() =>
      this.repository
        .createQueryBuilder()
        .update()
        .set({
          attempts: () => `"attempts" + 1`,
          lastError: reason,
          status: () => `CASE WHEN "attempts" + 1 >= :maxAttempts THEN 'failed' ELSE "status" END`,
        })
        .where(`"id" = :id AND "status" = 'pending'`, { id, maxAttempts })
        .returning(["status"])
        .execute(),
    );
    const [row] = result.raw as { status: OutboxStatus }[];
    return row?.status ?? null;
  }
}
