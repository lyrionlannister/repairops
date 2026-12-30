import { randomUUID } from "node:crypto";
import type { ConfirmChannel, Message } from "amqplib";
import { inject, singleton } from "tsyringe";
import { redisClient } from "../../../core/config/redis-client.js";
import { logger } from "../../../core/logging/logger.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import {
  OUTBOX_TARGETS,
  type BillingOutbox,
  type OutboxTarget,
} from "../entities/billing-outbox.entity.js";
import { BillingMessaging } from "./billing-messaging.js";

const LOCK_KEY = "billing_outbox_lock";
const LOCK_TTL_SECONDS = 60;
const RUN_EVERY_MS = 2000;
const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 20;
const CONFIRM_TIMEOUT_MS = 10_000;
const UNAVAILABLE_WARN_EVERY_MS = 60_000;
const NOT_FOUND = 404;
const BACKLOG_CHECK_EVERY_MS = 10 * 60_000;
const STALE_PENDING_MS = 15 * 60_000;

/** Borra el lock solo si sigue siendo de quien lo tomó. */
const RELEASE_LOCK = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

/**
 * Publica las filas pendientes del outbox en `<destino>.requests`, con routing key = tipo.
 * La entrega es "al menos una vez": una fila puede publicarse de nuevo con el mismo
 * `message_id`.
 */
@singleton()
export class OutboxRelayService {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private backlogCheckedAt: number | null = null;
  private readonly warnedAt = new Map<OutboxTarget, number>();

  constructor(
    @inject(BillingOutboxDao) private readonly outbox: BillingOutboxDao,
    @inject(BillingMessaging) private readonly messaging: BillingMessaging,
  ) {}

  /** Publica cada 2 s. Un lock en Redis deja una sola instancia publicando a la vez. */
  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.running ??= this.tick().finally(() => (this.running = null));
    }, RUN_EVERY_MS);
    this.timer.unref();
  }

  /** Deja de publicar y espera la publicación en curso. */
  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.running;
  }

  /**
   * Publica hasta 50 filas pendientes de cada destino, en orden de creación. Los destinos
   * son independientes entre sí.
   *
   * @throws {Error} El primer fallo de un destino, cuando todos ya terminaron.
   */
  async flush(): Promise<void> {
    const results = await Promise.allSettled(
      OUTBOX_TARGETS.map((target) => this.flushTarget(target)),
    );
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }

  private async tick(): Promise<void> {
    try {
      const token = randomUUID();
      const acquired = await redisClient.set(LOCK_KEY, token, "EX", LOCK_TTL_SECONDS, "NX");
      if (acquired !== "OK") return;
      try {
        await this.warnBacklog();
        await this.flush();
      } finally {
        await redisClient.eval(RELEASE_LOCK, 1, LOCK_KEY, token);
      }
    } catch (error) {
      logger.error("Outbox de cobro: no se pudo publicar", error);
    }
  }

  /**
   * Avisa de las filas descartadas o pendientes hace más de 15 minutos, contadas por destino
   * y tipo. Consulta como mucho cada 10 minutos. Un fallo del conteo se registra y no impide
   * publicar.
   */
  private async warnBacklog(): Promise<void> {
    const now = Date.now();
    if (this.backlogCheckedAt !== null && now - this.backlogCheckedAt < BACKLOG_CHECK_EVERY_MS) {
      return;
    }
    this.backlogCheckedAt = now;
    try {
      const backlog = await this.outbox.countBacklogAcrossTenants(new Date(now - STALE_PENDING_MS));
      if (backlog.length > 0) logger.warn("Outbox de cobro: mensajes sin salir", { backlog });
    } catch (error) {
      logger.warn("Outbox de cobro: no se pudo contar el atraso", error);
    }
  }

  /**
   * Un destino no disponible (sin canal o sin su exchange) no gasta intentos. El primer
   * fallo al publicar detiene el lote, para que ninguna fila posterior se adelante.
   */
  private async flushTarget(target: OutboxTarget): Promise<void> {
    const rows = await this.outbox.findPendingAcrossTenants(target, BATCH_SIZE);
    if (rows.length === 0) return;
    const connection = this.messaging[target];
    let channel: ConfirmChannel;
    try {
      channel = await connection.confirmChannel();
    } catch (error) {
      this.warnUnavailable(target, error);
      return;
    }
    for (const row of rows) {
      try {
        await publish(channel, row, connection.username);
      } catch (error) {
        if ((error as { code?: unknown }).code === NOT_FOUND) {
          this.warnUnavailable(target, error);
        } else {
          await this.recordFailure(row, error as Error);
        }
        return;
      }
      await this.outbox.markSentAcrossTenants(row.id);
    }
  }

  /** Como mucho un aviso por minuto y destino. */
  private warnUnavailable(target: OutboxTarget, error: unknown): void {
    const last = this.warnedAt.get(target);
    if (last !== undefined && Date.now() - last < UNAVAILABLE_WARN_EVERY_MS) return;
    this.warnedAt.set(target, Date.now());
    logger.warn("Outbox de cobro: destino no disponible", { target }, error);
  }

  private async recordFailure(row: BillingOutbox, error: Error): Promise<void> {
    const status = await this.outbox.recordFailureAcrossTenants(
      row.id,
      error.message,
      MAX_ATTEMPTS,
    );
    const context = { target: row.target, type: row.type, messageId: row.messageId };
    if (status === "failed") {
      logger.error("Outbox de cobro: mensaje descartado tras agotar los intentos", context);
    } else {
      logger.warn("Outbox de cobro: publicación fallida, se reintenta", context, error);
    }
  }
}

/**
 * Publica una fila y espera la confirmación del broker. Se publica con `mandatory`: el
 * broker confirma también lo que ninguna cola recibe, pero antes lo devuelve.
 *
 * @throws {Error} Si el broker la rechaza, la devuelve (`unroutable`), cierra el canal o no
 * responde en 10 s. Si cerró el canal, es el error que dio, con su `code`.
 */
function publish(channel: ConfirmChannel, row: BillingOutbox, userId: string): Promise<void> {
  const body = {
    version: 1,
    type: row.type,
    idempotencyKey: row.idempotencyKey,
    data: row.payload,
  };
  return new Promise((resolve, reject) => {
    let reason: Error | undefined;
    let returned = false;
    const onReturn = (message: Message): void => {
      if (message.properties.messageId === row.messageId) returned = true;
    };
    const onError = (error: Error): void => {
      reason = error;
    };
    const finish = (error: Error | null): void => {
      clearTimeout(timeout);
      channel.off("error", onError);
      channel.off("return", onReturn);
      if (error) reject(reason ?? error);
      else if (returned) reject(new Error("unroutable"));
      else resolve();
    };
    const timeout = setTimeout(
      () => finish(new Error("Sin confirmación del broker")),
      CONFIRM_TIMEOUT_MS,
    );
    channel.once("error", onError);
    channel.on("return", onReturn);
    try {
      channel.publish(
        `${row.target}.requests`,
        row.type,
        Buffer.from(JSON.stringify(body)),
        {
          messageId: row.messageId,
          userId,
          contentType: "application/json",
          persistent: true,
          mandatory: true,
        },
        (error: Error | null) => finish(error),
      );
    } catch (error) {
      finish(error as Error);
    }
  });
}
