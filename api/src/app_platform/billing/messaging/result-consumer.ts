import type { Channel, ConsumeMessage } from "amqplib";
import { logger } from "../../../core/logging/logger.js";
import type { InboundHandler, InboundMessage } from "./messaging.types.js";
import { pause } from "./pause.js";

const FIRST_REQUEUE_DELAY_MS = 2000;
const MAX_REQUEUE_DELAY_MS = 60_000;
const FAILURES_BEFORE_ERROR = 5;
const ENVELOPE_VERSION = 1;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** @returns `null` si el cuerpo no es un objeto JSON con `id` y `type`. */
function parseInbound(content: Buffer): InboundMessage | null {
  let body: unknown;
  try {
    body = JSON.parse(content.toString());
  } catch {
    return null;
  }
  if (!isRecord(body)) return null;
  const { version, id, type, occurredAt, data } = body;
  if (typeof id !== "string" || !id || typeof type !== "string" || !type) return null;
  return {
    version: typeof version === "number" ? version : 0,
    messageId: id,
    type,
    occurredAt: typeof occurredAt === "string" ? occurredAt : "",
    data: isRecord(data) ? data : {},
  };
}

/** Si el canal ya se cerró, el broker entrega el mensaje otra vez. */
function settle(action: () => void): void {
  try {
    action();
  } catch (error) {
    logger.debug("RabbitMQ: confirmación sobre un canal cerrado", error);
  }
}

/**
 * Entrega un mensaje al handler y lo confirma cuando este resuelve. Si lanza, lo devuelve a
 * la cola tras una espera que se duplica con cada fallo del mismo mensaje, de 2 a 60 s;
 * desde el quinto fallo se registra como error. Nunca descarta un mensaje válido. Un sobre de
 * versión distinta de 1 falla igual, sin llegar al handler. Un cuerpo inválido se confirma sin
 * atenderlo, para que no bloquee la cola. El log nunca incluye el cuerpo.
 *
 * @param failures Fallos seguidos por `messageId`; se borra al confirmar el mensaje.
 * @param stop Abortada, el mensaje fallido queda sin confirmar y el broker lo reentrega.
 */
export async function deliver(
  channel: Channel,
  message: ConsumeMessage,
  queue: string,
  handler: InboundHandler,
  stop: AbortSignal,
  failures: Map<string, number>,
): Promise<void> {
  const inbound = parseInbound(message.content);
  if (!inbound) {
    logger.error("Mensaje ilegible descartado", { queue });
    settle(() => channel.ack(message));
    return;
  }
  try {
    if (inbound.version !== ENVELOPE_VERSION) {
      throw new Error("Versión de sobre desconocida");
    }
    await handler(inbound);
    failures.delete(inbound.messageId);
    settle(() => channel.ack(message));
  } catch (error) {
    const { messageId, type } = inbound;
    const count = (failures.get(messageId) ?? 0) + 1;
    failures.set(messageId, count);
    const level = count >= FAILURES_BEFORE_ERROR ? "error" : "warn";
    logger[level](
      "Mensaje sin atender, vuelve a la cola",
      { queue, messageId, type, failures: count },
      error,
    );
    await pause(Math.min(FIRST_REQUEUE_DELAY_MS * 2 ** (count - 1), MAX_REQUEUE_DELAY_MS), stop);
    if (!stop.aborted) settle(() => channel.nack(message, false, true));
  }
}
