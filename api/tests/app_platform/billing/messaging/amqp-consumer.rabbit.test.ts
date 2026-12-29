import "reflect-metadata";
import { randomUUID } from "node:crypto";
import amqp, { type ChannelModel, type ConfirmChannel } from "amqplib";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AmqpConnection } from "../../../../src/app_platform/billing/messaging/amqp-connection.js";
import type { InboundMessage } from "../../../../src/app_platform/billing/messaging/messaging.types.js";
import { requiredEnv } from "../../../../src/core/config/env.js";
import { logger } from "../../../../src/core/logging/logger.js";

const URL_UNDER_TEST = requiredEnv("TEST_RABBITMQ_URL");
const EXCHANGE = "payments.results";
const QUEUE = "payments.results.repairops";

let broker: ChannelModel;
let channel: ConfirmChannel;
let connection: AmqpConnection;

const declare = async (): Promise<void> => {
  await channel.assertExchange(EXCHANGE, "direct", { durable: true });
  await channel.assertQueue(QUEUE, { durable: true, arguments: { "x-queue-type": "quorum" } });
  await channel.bindQueue(QUEUE, EXCHANGE, "repairops");
};

const send = async (body: string): Promise<void> => {
  channel.publish(EXCHANGE, "repairops", Buffer.from(body), { persistent: true });
  await channel.waitForConfirms();
};

const envelope = (id: string) => ({
  version: 1,
  id,
  type: "charge.approved",
  occurredAt: "2026-01-01T00:00:00.000Z",
  data: { chargeId: "c-1", amount: "23800.00" },
});

const pending = async (): Promise<number> => (await channel.checkQueue(QUEUE)).messageCount;

beforeAll(async () => {
  broker = await amqp.connect(URL_UNDER_TEST);
  channel = await broker.createConfirmChannel();
});

beforeEach(async () => {
  await channel.deleteQueue(QUEUE);
  connection = new AmqpConnection(URL_UNDER_TEST, "payments");
});

afterEach(async () => {
  await connection.close();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await channel.deleteQueue(QUEUE);
  await channel.deleteExchange(EXCHANGE);
  await broker.close();
});

describe("AmqpConnection.consume", () => {
  it("el consumidor espera a que exista la cola y después consume", async () => {
    const received: InboundMessage[] = [];
    const id = randomUUID();
    connection.consume(QUEUE, async (message) => void received.push(message));
    await new Promise((resolve) => setTimeout(resolve, 6000));
    await declare();
    await send(JSON.stringify(envelope(id)));
    await vi.waitFor(() => expect(received).toHaveLength(1), { timeout: 12_000, interval: 100 });
    const { version: _version, id: messageId, ...rest } = envelope(id);
    expect(received[0]).toEqual({ messageId, ...rest });
    await connection.close();
    await vi.waitFor(async () => expect(await pending()).toBe(0));
  }, 30_000);

  it("un handler que lanza deja el mensaje en la cola", async () => {
    await declare();
    const handler = vi.fn().mockRejectedValue(new Error("base caída"));
    connection.consume(QUEUE, handler);
    await send(JSON.stringify(envelope(randomUUID())));
    await vi.waitFor(() => expect(handler.mock.calls.length).toBeGreaterThanOrEqual(2), {
      timeout: 10_000,
      interval: 100,
    });
    await connection.close();
    await vi.waitFor(async () => expect(await pending()).toBe(1), { timeout: 5000 });
  }, 20_000);

  it("un cuerpo inválido recibe ack y se registra", async () => {
    await declare();
    const logged = vi.spyOn(logger, "error");
    const received: InboundMessage[] = [];
    const id = randomUUID();
    await send("esto no es JSON");
    await send(JSON.stringify({ type: "charge.approved", data: {} }));
    await send(JSON.stringify(envelope(id)));
    connection.consume(QUEUE, async (message) => void received.push(message));
    await vi.waitFor(() => expect(received).toHaveLength(1), { timeout: 10_000, interval: 100 });
    expect(received[0]?.messageId).toBe(id);
    expect(logged).toHaveBeenCalledTimes(2);
    await connection.close();
    await vi.waitFor(async () => expect(await pending()).toBe(0), { timeout: 5000 });
  }, 20_000);

  it("vuelve a consumir si la cola se borra y se crea de nuevo", async () => {
    await declare();
    const handler = vi.fn().mockResolvedValue(undefined);
    connection.consume(QUEUE, handler);
    await send(JSON.stringify(envelope(randomUUID())));
    await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(1), { timeout: 10_000 });
    await channel.deleteQueue(QUEUE);
    await declare();
    await send(JSON.stringify(envelope(randomUUID())));
    await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(2), {
      timeout: 15_000,
      interval: 100,
    });
  }, 30_000);
});
