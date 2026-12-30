import "reflect-metadata";
import amqp, { type ChannelModel, type ConfirmChannel, type GetMessage } from "amqplib";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { AmqpConnection } from "../../../../src/app_platform/billing/messaging/amqp-connection.js";
import type { BillingMessaging } from "../../../../src/app_platform/billing/messaging/billing-messaging.js";
import { OutboxRelayService } from "../../../../src/app_platform/billing/messaging/outbox-relay.service.js";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { requiredEnv } from "../../../../src/core/config/env.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";

const URL_UNDER_TEST = requiredEnv("TEST_RABBITMQ_URL");
const EXCHANGE = "payments.requests";
const QUEUE = "test.payments.requests";
const tenantId = `${Date.now()}3`;

let broker: ChannelModel;
let channel: ConfirmChannel;
let payments: AmqpConnection;
let invoicing: AmqpConnection;
let dao: BillingOutboxDao;

const published = async (): Promise<Map<string, GetMessage>> => {
  const messages = new Map<string, GetMessage>();
  for (;;) {
    const message = await channel.get(QUEUE, { noAck: true });
    if (!message) return messages;
    messages.set(String(message.properties.messageId), message);
  }
};

beforeAll(async () => {
  await AppDataSource.initialize();
  dao = new BillingOutboxDao(AppDataSource.getRepository(BillingOutbox));
  broker = await amqp.connect(URL_UNDER_TEST);
  channel = await broker.createConfirmChannel();
  await channel.assertExchange(EXCHANGE, "topic", { durable: true });
  await channel.assertQueue(QUEUE, { durable: true });
  await channel.bindQueue(QUEUE, EXCHANGE, "#");
  payments = new AmqpConnection(URL_UNDER_TEST, "payments");
  invoicing = new AmqpConnection(URL_UNDER_TEST, "invoicing");
});

/** Sin filas ajenas pendientes, la de cada prueba es la primera de su lote. */
beforeEach(async () => {
  await AppDataSource.query(
    `DELETE FROM "billing_outbox" WHERE "status" = 'pending' AND current_database() = 'repairops_test'`,
  );
});

afterAll(async () => {
  await payments.close();
  await invoicing.close();
  await channel.deleteQueue(QUEUE);
  await channel.deleteExchange(EXCHANGE);
  await channel.deleteExchange("invoicing.requests");
  await broker.close();
  await AppDataSource.destroy();
});

describe("OutboxRelayService.flush", () => {
  it("el relay publica con message_id, user_id y routing key = type, y marca sent", async () => {
    const row = await runWithTenant(tenantId, () =>
      dao.enqueue({
        target: "payments",
        type: "charge.create",
        idempotencyKey: `charge:${tenantId}`,
        payload: { itemCode: "extra-user", quantity: 1 },
        requestHash: "a".repeat(64),
      }),
    );
    const relay = new OutboxRelayService(dao, { payments, invoicing } as BillingMessaging);

    await relay.flush();

    const message = await vi.waitFor(async () => {
      const found = (await published()).get(row.messageId);
      expect(found).toBeDefined();
      return found as GetMessage;
    });
    expect(message.fields.routingKey).toBe("charge.create");
    expect(message.properties).toMatchObject({
      messageId: row.messageId,
      userId: decodeURIComponent(new URL(URL_UNDER_TEST).username),
      contentType: "application/json",
      deliveryMode: 2,
    });
    expect(JSON.parse(message.content.toString())).toEqual({
      version: 1,
      type: "charge.create",
      idempotencyKey: `charge:${tenantId}`,
      data: { itemCode: "extra-user", quantity: 1 },
    });
    expect(await dao.findByMessageIdAcrossTenants(row.messageId)).toMatchObject({
      status: "sent",
      attempts: 0,
    });
  });

  const invoice = (key: string) =>
    runWithTenant(tenantId, () =>
      dao.enqueue({
        target: "invoicing",
        type: "invoice.requested",
        idempotencyKey: `${key}:${tenantId}`,
        payload: {},
        requestHash: "b".repeat(64),
      }),
    );

  it("sin el exchange de destino la fila sigue pendiente y no gasta intentos", async () => {
    const row = await invoice("missing");
    await channel.deleteExchange("invoicing.requests");
    const relay = new OutboxRelayService(dao, { payments, invoicing } as BillingMessaging);

    await relay.flush();
    await relay.flush();

    expect(await dao.findByMessageIdAcrossTenants(row.messageId)).toMatchObject({
      status: "pending",
      attempts: 0,
      lastError: null,
    });
  });

  it("sin cola enlazada a la routing key la fila no queda sent", async () => {
    const row = await invoice("unroutable");
    await channel.assertExchange("invoicing.requests", "topic", { durable: true });
    const relay = new OutboxRelayService(dao, { payments, invoicing } as BillingMessaging);

    await relay.flush();

    const stored = await dao.findByMessageIdAcrossTenants(row.messageId);
    expect(stored).toMatchObject({ status: "pending", attempts: 1 });
    expect(stored?.lastError).toContain("unroutable");
  });
});
