import { randomUUID } from "node:crypto";
import { IsNull, Repository, type SelectQueryBuilder } from "typeorm";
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

/** Cuántos mensajes de un destino y tipo están sin salir. */
export interface OutboxBacklog {
  target: OutboxTarget;
  type: string;
  status: OutboxStatus;
  count: number;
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
   * Cambia el contenido de un mensaje del taller activo que aún no se envió, conservando su
   * `message_id`, en una sola sentencia. Uno `pending` mantiene sus intentos; uno `failed`
   * vuelve a `pending` con los intentos en cero. Uno `sent` no cambia.
   */
  async replaceUnsent(
    target: OutboxTarget,
    idempotencyKey: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const ifFailed = (column: string, value: string) => () =>
      `CASE WHEN "status" = 'failed' THEN ${value} ELSE "${column}" END`;
    await this.repository
      .createQueryBuilder()
      .update()
      .set({
        payload,
        status: "pending",
        attempts: ifFailed("attempts", "0"),
        lastError: ifFailed("last_error", "NULL"),
        resolvedAt: ifFailed("resolved_at", "NULL"),
      } as object)
      .where(
        `"tenant_id" = :tenantId AND "target" = :target AND "idempotency_key" = :idempotencyKey`,
        { tenantId: this.currentTenantId(), target, idempotencyKey },
      )
      .andWhere(`"status" IN ('pending', 'failed')`)
      .execute();
  }

  /** El mensaje del taller activo con esa clave. */
  async findByTargetKey(target: OutboxTarget, idempotencyKey: string): Promise<BillingOutbox | null> {
    return this.findOne({ target, idempotencyKey });
  }

  /** Si el taller activo tiene mensajes sin respuesta del destino y sin darse por perdidos. */
  async hasUnresolved(target: OutboxTarget): Promise<boolean> {
    return this.unresolved(target).getExists();
  }

  /** Los mensajes de ese tipo que cuentan para {@link hasUnresolved}. */
  async findUnresolved(target: OutboxTarget, type: string): Promise<BillingOutbox[]> {
    return this.unresolved(target).andWhere("entity.type = :type", { type }).getMany();
  }

  private unresolved(target: OutboxTarget): SelectQueryBuilder<BillingOutbox> {
    return this.scoped()
      .andWhere("entity.target = :target AND entity.resolvedAt IS NULL", { target })
      .andWhere("entity.status <> 'failed'");
  }

  /**
   * El mensaje `failed` más reciente del taller activo hacia un destino, salvo que después de
   * él otro se haya resuelto con éxito.
   */
  async findStandingFailure(target: OutboxTarget): Promise<BillingOutbox | null> {
    const failed = await this.scoped()
      .andWhere("entity.target = :target AND entity.status = 'failed'", { target })
      .orderBy("entity.id", "DESC")
      .getOne();
    if (!failed) return null;
    const succeededAfter = await this.scoped()
      .andWhere("entity.target = :target AND entity.status = 'sent'", { target })
      .andWhere("entity.resolvedAt IS NOT NULL AND entity.id > :id", { id: failed.id })
      .getExists();
    return succeededAfter ? null : failed;
  }

  /** Para resultados que citan el mensaje original y no traen taller. */
  async findByMessageIdAcrossTenants(messageId: string): Promise<BillingOutbox | null> {
    return allowSystemScope(() => this.repository.findOneBy({ messageId }));
  }

  /**
   * Anota la respuesta del destino a un mensaje. `sent` marca que lo atendió, aunque aún
   * figurara sin enviar. `failed` guarda el código del rechazo y no cambia una fila ya
   * resuelta.
   */
  async resolveAcrossTenants(
    target: OutboxTarget,
    messageId: string,
    outcome: { status: "sent" } | { status: "failed"; code: string },
  ): Promise<void> {
    await allowSystemScope(() =>
      this.repository.update(
        {
          target,
          messageId,
          ...(outcome.status === "failed" ? { resolvedAt: IsNull() } : {}),
        },
        {
          status: outcome.status,
          lastError: outcome.status === "failed" ? outcome.code : null,
          resolvedAt: new Date(),
        },
      ),
    );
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

  /** Las filas `failed` y las `pending` creadas antes de `pendingBefore`, contadas. */
  async countBacklogAcrossTenants(pendingBefore: Date): Promise<OutboxBacklog[]> {
    return allowSystemScope(() =>
      this.repository
        .createQueryBuilder("entity")
        .select("entity.target", "target")
        .addSelect("entity.type", "type")
        .addSelect("entity.status", "status")
        .addSelect("COUNT(*)::int", "count")
        .where(
          "entity.status = 'failed' OR (entity.status = 'pending' AND entity.createdAt < :pendingBefore)",
          { pendingBefore },
        )
        .groupBy("entity.target")
        .addGroupBy("entity.type")
        .addGroupBy("entity.status")
        .getRawMany<OutboxBacklog>(),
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
