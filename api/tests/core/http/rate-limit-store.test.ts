import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  RedisRateLimitStore,
  type RateLimitRedisClient,
} from "../../../src/core/http/redis-rate-limit-store.js";

// OWASP B6: almacén compartido en Redis para auth, con caída a memoria si
// Redis no responde, y límite generoso para webhooks.
function fakeRedis(): RateLimitRedisClient & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  return {
    counts,
    eval: async (_script, _numKeys, key, windowMs) => {
      const hits = (counts.get(key) ?? 0) + 1;
      counts.set(key, hits);
      return [hits, windowMs];
    },
    decr: async (key) => counts.set(key, Math.max((counts.get(key) ?? 0) - 1, 0)),
    del: async (key) => counts.delete(key),
    get: async (key) => (counts.has(key) ? String(counts.get(key)) : null),
    pttl: async () => 60_000,
  };
}

describe("RedisRateLimitStore", () => {
  it("cuenta en Redis con prefijo por limitador", async () => {
    const redis = fakeRedis();
    const store = new RedisRateLimitStore("auth-login", redis, true);
    store.init({ windowMs: 900_000 } as never);

    expect((await store.increment("203.0.113.9")).totalHits).toBe(1);
    expect((await store.increment("203.0.113.9")).totalHits).toBe(2);
    expect([...redis.counts.keys()]).toEqual(["repairops:ratelimit:auth-login:203.0.113.9"]);
    await store.resetKey("203.0.113.9");
    expect(redis.counts.size).toBe(0);
  });

  it("si Redis falla, cae a memoria y sigue contando", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const broken: RateLimitRedisClient = {
        eval: async () => {
          throw new Error("redis caído");
        },
        decr: async () => undefined,
        del: async () => undefined,
        get: async () => null,
        pttl: async () => -2,
      };
      const store = new RedisRateLimitStore("auth-login", broken, true);
      store.init({ windowMs: 900_000 } as never);

      expect((await store.increment("203.0.113.9")).totalHits).toBe(1);
      expect((await store.increment("203.0.113.9")).totalHits).toBe(2);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("deshabilitado cuenta solo en memoria, sin tocar Redis", async () => {
    const redis = fakeRedis();
    const store = new RedisRateLimitStore("auth-login", redis, false);
    store.init({ windowMs: 900_000 } as never);
    expect((await store.increment("203.0.113.9")).totalHits).toBe(1);
    expect(redis.counts.size).toBe(0);
  });
});

describe("webhookRateLimit", () => {
  it("existe un límite (generoso) y responde 429 al pasarlo", async () => {
    process.env.RATE_LIMIT_WEBHOOK_MAX = "2";
    vi.resetModules();
    try {
      const { webhookRateLimit } = await import("../../../src/core/http/rate-limit.js");
      const app = express();
      app.set("trust proxy", 1);
      app.use("/api/v1/billing/webhook", webhookRateLimit, (_req, res) => {
        res.status(200).json({ ok: true });
      });
      expect((await request(app).post("/api/v1/billing/webhook")).status).toBe(200);
      expect((await request(app).post("/api/v1/billing/webhook")).status).toBe(200);
      expect((await request(app).post("/api/v1/billing/webhook")).status).toBe(429);
    } finally {
      delete process.env.RATE_LIMIT_WEBHOOK_MAX;
      vi.resetModules();
    }
  });
});
