import type { Channel, ConsumeMessage } from "amqplib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pause = vi.hoisted(() => vi.fn());
vi.mock("../../../../src/app_platform/billing/messaging/pause.js", () => ({ pause }));

/** Los archivos de prueba comparten módulos ya cargados: sin reiniciarlos el mock no aplica. */
vi.resetModules();
const { logger } = await import("../../../../src/core/logging/logger.js");
const { deliver } =
  await import("../../../../src/app_platform/billing/messaging/result-consumer.js");

const channel = { ack: vi.fn(), nack: vi.fn() };
const message = (id: string, version: number | undefined = 1) =>
  ({
    content: Buffer.from(
      JSON.stringify({ version, id, type: "charge.approved", data: { secret: "x" } }),
    ),
  }) as ConsumeMessage;

const failures = new Map<string, number>();
const run = (id: string, handler: () => Promise<void>) =>
  deliver(
    channel as unknown as Channel,
    message(id),
    "q",
    handler,
    new AbortController().signal,
    failures,
  );
const fail = () => Promise.reject(new Error("base caída"));
const waits = () => pause.mock.calls.map(([ms]) => ms as number);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  failures.clear();
});

describe("deliver", () => {
  it("duplica la espera de cada fallo hasta 60 s y registra error desde el quinto", async () => {
    const errors = vi.spyOn(logger, "error");
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      await run("a", fail);
      expect(errors).toHaveBeenCalledTimes(Math.max(attempt - 4, 0));
    }
    expect(waits()).toEqual([2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000, 60_000]);
    expect(channel.nack).toHaveBeenCalledTimes(8);
    expect(channel.ack).not.toHaveBeenCalled();
    expect(errors).toHaveBeenLastCalledWith(
      expect.any(String),
      { queue: "q", messageId: "a", type: "charge.approved", failures: 8 },
      expect.any(Error),
    );
  });

  it("cuenta cada mensaje por separado y el ack borra su contador", async () => {
    await run("a", fail);
    await run("a", fail);
    await run("b", fail);
    await run("a", () => Promise.resolve());
    await run("a", fail);
    expect(waits()).toEqual([2000, 4000, 2000, 2000]);
    expect(channel.ack).toHaveBeenCalledTimes(1);
  });

  it("no atiende ni confirma una versión de sobre desconocida", async () => {
    const warned = vi.spyOn(logger, "warn");
    const handler = vi.fn().mockResolvedValue(undefined);
    for (const [id, version] of [
      ["v2", 2],
      ["sin-version", 0],
    ] as const) {
      await deliver(
        channel as unknown as Channel,
        message(id, version),
        "q",
        handler,
        new AbortController().signal,
        failures,
      );
    }
    expect(handler).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledTimes(2);
    expect(waits()).toEqual([2000, 2000]);
    expect(warned).toHaveBeenCalledTimes(2);
  });
});
