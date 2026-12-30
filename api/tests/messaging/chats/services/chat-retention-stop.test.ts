import "reflect-metadata";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessageDao } from "../../../../src/messaging/chats/daos/chat-message.dao.js";
import type { ChatStatsDao } from "../../../../src/messaging/chats/daos/chat-stats.dao.js";

const redis = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("../../../../src/core/config/redis-client.js", () => ({ redisClient: redis }));

/** Los archivos de prueba comparten módulos ya cargados: sin reiniciarlos el mock no aplica. */
vi.resetModules();
const { ChatRetentionService } = await import(
  "../../../../src/messaging/chats/services/chat-retention.service.js"
);

describe("ChatRetentionService.stop", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("no vuelve a purgar y espera la purga en curso", async () => {
    vi.useFakeTimers();
    redis.set.mockResolvedValue("OK");
    let finish: () => void = () => undefined;
    const purgeBefore = vi.fn(() => new Promise<number>((resolve) => (finish = () => resolve(0))));
    const service = new ChatRetentionService(
      { purgeBefore } as unknown as ChatMessageDao,
      { purgeBefore: vi.fn() } as unknown as ChatStatsDao,
    );
    service.start();
    await vi.advanceTimersByTimeAsync(0);
    let stopped = false;

    const stopping = service.stop().then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);

    finish();
    await stopping;
    await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
    expect(redis.set).toHaveBeenCalledTimes(1);
  });
});
