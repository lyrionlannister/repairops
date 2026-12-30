import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import type { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import type { BillingMessaging } from "../../../../src/app_platform/billing/messaging/billing-messaging.js";

const redis = vi.hoisted(() => ({ set: vi.fn(), eval: vi.fn() }));
vi.mock("../../../../src/core/config/redis-client.js", () => ({ redisClient: redis }));

/** Los archivos de prueba comparten módulos ya cargados: sin reiniciarlos el mock no aplica. */
vi.resetModules();
const { logger } = await import("../../../../src/core/logging/logger.js");
const { OutboxRelayService } =
  await import("../../../../src/app_platform/billing/messaging/outbox-relay.service.js");

const row = (id: string) =>
  ({
    id,
    target: "payments",
    type: "charge.create",
    idempotencyKey: `k${id}`,
    messageId: `m${id}`,
    payload: {},
  }) as unknown as BillingOutbox;

const dao = {
  findPendingAcrossTenants: vi.fn(),
  markSentAcrossTenants: vi.fn(),
  recordFailureAcrossTenants: vi.fn(),
  countBacklogAcrossTenants: vi.fn(),
};
const channel = { publish: vi.fn(), on: vi.fn(), once: vi.fn(), off: vi.fn() };
const payments = { username: "repairops", confirmChannel: vi.fn() };
const invoicing = { username: "repairops", confirmChannel: vi.fn() };

const relay = () =>
  new OutboxRelayService(
    dao as unknown as BillingOutboxDao,
    { payments, invoicing } as unknown as BillingMessaging,
  );

beforeEach(() => {
  vi.resetAllMocks();
  dao.findPendingAcrossTenants.mockImplementation(async (target: string) =>
    target === "payments" ? [row("1"), row("2")] : [],
  );
  dao.countBacklogAcrossTenants.mockResolvedValue([]);
  payments.confirmChannel.mockResolvedValue(channel);
  channel.publish.mockImplementation((...args: unknown[]) => {
    (args[4] as (error: Error | null) => void)(null);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("OutboxRelayService", () => {
  it("pide hasta 50 filas por destino y marca cada una al confirmarse", async () => {
    await relay().flush();
    expect(dao.findPendingAcrossTenants).toHaveBeenCalledWith("payments", 50);
    expect(dao.findPendingAcrossTenants).toHaveBeenCalledWith("invoicing", 50);
    expect(dao.markSentAcrossTenants.mock.calls).toEqual([["1"], ["2"]]);
  });

  it("sin conexión no publica ni gasta intentos", async () => {
    payments.confirmChannel.mockRejectedValue(new Error("ECONNREFUSED"));
    await relay().flush();
    expect(channel.publish).not.toHaveBeenCalled();
    expect(dao.recordFailureAcrossTenants).not.toHaveBeenCalled();
  });

  it("un rechazo cuenta un intento y detiene el lote para conservar el orden", async () => {
    channel.publish.mockImplementation((...args: unknown[]) => {
      (args[4] as (error: Error) => void)(new Error("message nacked"));
    });
    dao.recordFailureAcrossTenants.mockResolvedValue("pending");
    const logged = vi.spyOn(logger, "error");
    await relay().flush();
    expect(dao.recordFailureAcrossTenants.mock.calls).toEqual([["1", "message nacked", 20]]);
    expect(dao.markSentAcrossTenants).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });

  it("un exchange ausente no gasta intentos, corta el lote y avisa una vez por minuto", async () => {
    vi.useFakeTimers();
    let onError: (error: Error) => void = () => undefined;
    channel.once.mockImplementation((_event: string, listener: (error: Error) => void) => {
      onError = listener;
    });
    channel.publish.mockImplementation((...args: unknown[]) => {
      onError(Object.assign(new Error("NOT_FOUND - no exchange"), { code: 404 }));
      (args[4] as (error: Error) => void)(new Error("channel closed"));
    });
    const logged = vi.spyOn(logger, "warn");
    const service = relay();
    await service.flush();
    await service.flush();
    expect(channel.publish).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    await service.flush();
    expect(logged).toHaveBeenCalledTimes(2);
    expect(dao.recordFailureAcrossTenants).not.toHaveBeenCalled();
    expect(dao.markSentAcrossTenants).not.toHaveBeenCalled();
  });

  it("un mensaje devuelto cuenta un intento aunque el broker lo confirme", async () => {
    let onReturn: (message: unknown) => void = () => undefined;
    channel.on.mockImplementation((_event: string, listener: (message: unknown) => void) => {
      onReturn = listener;
    });
    channel.publish.mockImplementation((...args: unknown[]) => {
      onReturn({ properties: { messageId: "m1" } });
      (args[4] as (error: Error | null) => void)(null);
    });
    dao.recordFailureAcrossTenants.mockResolvedValue("pending");
    await relay().flush();
    expect(dao.recordFailureAcrossTenants.mock.calls).toEqual([["1", "unroutable", 20]]);
    expect(dao.markSentAcrossTenants).not.toHaveBeenCalled();
  });

  it("registra como error la fila que agota los intentos", async () => {
    channel.publish.mockImplementation(() => {
      throw new Error("Channel closed");
    });
    dao.recordFailureAcrossTenants.mockResolvedValue("failed");
    const logged = vi.spyOn(logger, "error");
    await relay().flush();
    expect(logged).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ messageId: "m1", type: "charge.create" }),
    );
  });

  it("sin confirmación en 10 s cuenta un intento", async () => {
    vi.useFakeTimers();
    channel.publish.mockImplementation(() => true);
    dao.recordFailureAcrossTenants.mockResolvedValue("pending");
    const done = relay().flush();
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(dao.recordFailureAcrossTenants).toHaveBeenCalledWith("1", expect.any(String), 20);
  });

  it("cada 2 s toma el lock, publica y lo suelta; sin lock no publica", async () => {
    vi.useFakeTimers();
    redis.set.mockResolvedValueOnce("OK").mockResolvedValue(null);
    const service = relay();
    service.start();
    service.start();
    await vi.advanceTimersByTimeAsync(4000);
    await service.stop();
    await vi.advanceTimersByTimeAsync(4000);
    expect(redis.set).toHaveBeenCalledTimes(2);
    expect(redis.set).toHaveBeenCalledWith(
      "billing_outbox_lock",
      expect.any(String),
      "EX",
      60,
      "NX",
    );
    expect(dao.markSentAcrossTenants).toHaveBeenCalledTimes(2);
    expect(redis.eval).toHaveBeenCalledTimes(1);
    expect(redis.eval.mock.calls[0]?.[3]).toBe(redis.set.mock.calls[0]?.[1]);
  });

  it("avisa de filas fallidas o atrasadas como mucho cada 10 minutos", async () => {
    vi.useFakeTimers();
    redis.set.mockResolvedValue("OK");
    dao.findPendingAcrossTenants.mockResolvedValue([]);
    const backlog = [{ target: "payments", type: "charge.create", status: "failed", count: 2 }];
    dao.countBacklogAcrossTenants.mockResolvedValue(backlog);
    const logged = vi.spyOn(logger, "warn");
    const startedAt = Date.now();
    const service = relay();
    service.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(dao.countBacklogAcrossTenants).toHaveBeenCalledWith(
      new Date(startedAt + 2000 - 15 * 60_000),
    );
    expect(logged).toHaveBeenCalledWith(expect.any(String), { backlog });
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    expect(logged).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(logged).toHaveBeenCalledTimes(2);
    await service.stop();
  });

  it("sin atraso no avisa", async () => {
    vi.useFakeTimers();
    redis.set.mockResolvedValue("OK");
    dao.findPendingAcrossTenants.mockResolvedValue([]);
    const logged = vi.spyOn(logger, "warn");
    const service = relay();
    service.start();
    await vi.advanceTimersByTimeAsync(2000);
    await service.stop();
    expect(logged).not.toHaveBeenCalled();
  });

  it("stop espera la publicación en curso", async () => {
    vi.useFakeTimers();
    redis.set.mockResolvedValue("OK");
    let confirm: () => void = () => undefined;
    channel.publish.mockImplementation((...args: unknown[]) => {
      confirm = () => (args[4] as (error: Error | null) => void)(null);
    });
    dao.findPendingAcrossTenants.mockImplementation(async (target: string) =>
      target === "payments" ? [row("1")] : [],
    );
    const service = relay();
    service.start();
    await vi.advanceTimersByTimeAsync(2000);
    let stopped = false;
    const stopping = Promise.resolve(service.stop()).then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    confirm();
    await stopping;
    expect(dao.markSentAcrossTenants).toHaveBeenCalledWith("1");
  });

  it("un fallo al contar el atraso no frena la publicación", async () => {
    vi.useFakeTimers();
    redis.set.mockResolvedValue("OK");
    dao.countBacklogAcrossTenants.mockRejectedValue(new Error("consulta cancelada"));
    const service = relay();
    service.start();
    await vi.advanceTimersByTimeAsync(2000);
    await service.stop();
    expect(dao.markSentAcrossTenants).toHaveBeenCalledTimes(2);
  });
});

describe("OutboxRelayService: fallo de un destino", () => {
  it("no suelta el lock mientras otro destino sigue publicando", async () => {
    vi.useFakeTimers();
    redis.set.mockResolvedValueOnce("OK").mockResolvedValue(null);
    let release = (): void => undefined;
    dao.findPendingAcrossTenants.mockImplementation((target: string) =>
      target === "payments"
        ? Promise.reject(new Error("sin base"))
        : new Promise((resolve) => (release = () => resolve([]))),
    );
    const logged = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const subject = relay();
    subject.start();
    await vi.advanceTimersByTimeAsync(2000);

    expect(redis.eval).not.toHaveBeenCalled();
    release();
    await subject.stop();

    expect(redis.eval).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalled();
  });
});
