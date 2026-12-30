import amqp, { type Channel, type ChannelModel, type ConfirmChannel } from "amqplib";
import { logger } from "../../../core/logging/logger.js";
import type { InboundHandler } from "./messaging.types.js";
import { pause } from "./pause.js";
import { deliver } from "./result-consumer.js";

const MIN_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30_000;
const CONNECT_TIMEOUT_MS = 10_000;
const QUEUE_RETRY_MS = 5000;
const PREFETCH = 10;
const NOT_FOUND = 404;

/**
 * Conexión con un vhost de RabbitMQ. Se abre al usarla y se vuelve a abrir tras un corte,
 * esperando entre intentos fallidos de 1 a 30 s. Nunca declara colas ni exchanges.
 */
export class AmqpConnection {
  /** Usuario de la URL; el broker solo acepta publicar con este `user_id`. */
  readonly username: string;

  private readonly stop = new AbortController();
  private readonly consumers: Promise<void>[] = [];
  private readonly deliveries = new Set<Promise<void>>();
  private readonly failures = new Map<string, number>();
  private current: Promise<ChannelModel> | null = null;
  private confirm: Promise<ConfirmChannel> | null = null;
  private backoffMs = 0;
  private retryAt = 0;

  constructor(
    private readonly url: string,
    private readonly name: string,
  ) {
    this.username = decodeURIComponent(new URL(url).username) || "guest";
  }

  /**
   * Canal con confirmaciones, compartido hasta que se cierra.
   *
   * @throws {Error} Si la conexión está cerrada, en espera de reintento o el broker no responde.
   */
  confirmChannel(): Promise<ConfirmChannel> {
    this.confirm ??= this.openConfirmChannel().catch((error: unknown) => {
      this.confirm = null;
      throw error;
    });
    return this.confirm;
  }

  /**
   * Consume la cola en segundo plano hasta `close`. Mientras la cola no exista, la comprueba
   * cada 5 s; si el broker o el canal se cierran, vuelve a suscribirse.
   */
  consume(queue: string, handler: InboundHandler): void {
    this.consumers.push(this.consumeLoop(queue, handler));
  }

  /**
   * Deja de atender, espera las entregas en curso para que alcancen a confirmar y cierra la
   * conexión. Lo que llegue entretanto queda sin confirmar y el broker lo entrega de nuevo.
   */
  async close(): Promise<void> {
    this.stop.abort();
    await Promise.allSettled(this.deliveries);
    const connection = await this.current?.catch(() => null);
    await connection?.close().catch(() => undefined);
    await Promise.all(this.consumers);
  }

  private async openConfirmChannel(): Promise<ConfirmChannel> {
    const connection = await this.connection();
    const channel = await connection.createConfirmChannel();
    this.watch(channel);
    channel.once("close", () => {
      this.confirm = null;
    });
    return channel;
  }

  private connection(): Promise<ChannelModel> {
    if (this.stop.signal.aborted) return Promise.reject(new Error("RabbitMQ: conexión cerrada"));
    if (this.current) return this.current;
    if (Date.now() < this.retryAt) {
      return Promise.reject(new Error("RabbitMQ: en espera para reconectar"));
    }
    this.current = this.connect();
    return this.current;
  }

  private async connect(): Promise<ChannelModel> {
    try {
      const connection = await amqp.connect(this.url, { timeout: CONNECT_TIMEOUT_MS });
      this.backoffMs = 0;
      connection.on("error", (error) => logger.warn("RabbitMQ: error", { vhost: this.name }, error));
      connection.on("close", () => {
        this.current = null;
        this.confirm = null;
        if (!this.stop.signal.aborted) logger.warn("RabbitMQ desconectado", { vhost: this.name });
      });
      logger.info("RabbitMQ conectado", { vhost: this.name });
      return connection;
    } catch (error) {
      this.current = null;
      this.backoffMs = Math.min(Math.max(this.backoffMs * 2, MIN_BACKOFF_MS), MAX_BACKOFF_MS);
      this.retryAt = Date.now() + this.backoffMs;
      logger.warn(
        "RabbitMQ sin conexión",
        { vhost: this.name, retryInMs: this.backoffMs },
        error,
      );
      throw error;
    }
  }

  /** El manejador de `error` evita que el cierre de un canal termine el proceso. */
  private watch(channel: Channel): void {
    channel.on("error", (error) => logger.debug("RabbitMQ: canal", { vhost: this.name }, error));
  }

  private async consumeLoop(queue: string, handler: InboundHandler): Promise<void> {
    let warned = false;
    while (!this.stop.signal.aborted) {
      try {
        await this.session(queue, handler, () => {
          warned = false;
        });
        await pause(MIN_BACKOFF_MS, this.stop.signal);
      } catch (error) {
        const missing = (error as { code?: unknown }).code === NOT_FOUND;
        const connected = this.retryAt <= Date.now();
        if (!this.stop.signal.aborted && connected && !warned) {
          logger.warn(
            missing ? "La cola aún no existe" : "No se pudo consumir la cola",
            { vhost: this.name, queue },
            ...(missing ? [] : [error]),
          );
          warned = true;
        }
        await pause(connected ? QUEUE_RETRY_MS : this.retryAt - Date.now(), this.stop.signal);
      }
    }
  }

  /**
   * Una suscripción, hasta que se cierra su canal. `checkQueue` es pasivo y un 404 cierra
   * el canal, así que cada intento usa uno propio y la conexión compartida sigue abierta.
   *
   * @throws Si no hay conexión o la cola no existe.
   */
  private async session(
    queue: string,
    handler: InboundHandler,
    subscribed: () => void,
  ): Promise<void> {
    const connection = await this.connection();
    const channel = await connection.createChannel();
    this.watch(channel);
    const closed = new Promise<void>((resolve) => channel.once("close", () => resolve()));
    const close = (): Promise<void> => channel.close().catch(() => undefined);
    try {
      await channel.checkQueue(queue);
      await channel.prefetch(PREFETCH);
      await channel.consume(queue, (message) => {
        if (!message) return void close();
        if (this.stop.signal.aborted) return;
        const delivery = deliver(
          channel,
          message,
          queue,
          handler,
          this.stop.signal,
          this.failures,
        ).finally(() => this.deliveries.delete(delivery));
        this.deliveries.add(delivery);
      });
    } catch (error) {
      await close();
      throw error;
    }
    subscribed();
    logger.info("Consumiendo cola", { vhost: this.name, queue });
    await closed;
  }
}
