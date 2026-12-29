import type { Channel, ConsumeMessage } from "amqplib";
import { logger } from "../../../core/logging/logger.js";
import type { InboundHandler, InboundMessage } from "./messaging.types.js";
import { pause } from "./pause.js";

const REQUEUE_DELAY_MS = 2000;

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
  const { id, type, occurredAt, data } = body;
  if (typeof id !== "string" || !id || typeof type !== "string" || !type) return null;
  return {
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
 * la cola tras 2 s. Un cuerpo inválido se confirma sin atenderlo, para que no bloquee la
 * cola. El log nunca incluye el cuerpo.
 *
 * @param stop Abortada, el mensaje fallido queda sin confirmar y el broker lo reentrega.
 */
export async function deliver(
  channel: Channel,
  message: ConsumeMessage,
  queue: string,
  handler: InboundHandler,
  stop: AbortSignal,
): Promise<void> {
  const inbound = parseInbound(message.content);
  if (!inbound) {
    logger.error("Mensaje ilegible descartado", { queue });
    settle(() => channel.ack(message));
    return;
  }
  try {
    await handler(inbound);
    settle(() => channel.ack(message));
  } catch (error) {
    logger.warn(
      "Mensaje sin atender, vuelve a la cola",
      { queue, messageId: inbound.messageId, type: inbound.type },
      error,
    );
    await pause(REQUEUE_DELAY_MS, stop);
    if (!stop.aborted) settle(() => channel.nack(message, false, true));
  }
}
