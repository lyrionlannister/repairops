import { logger } from "../logging/logger.js";
import { Redis } from "ioredis";
import {
  MemoryStore,
  type ClientRateLimitInfo,
  type Options,
  type Store,
} from "express-rate-limit";
import { env } from "../config/env.js";
import { redisConnectionOptions } from "../config/redis-client.js";

// Almacén compartido de rate limiting en Redis (OWASP B6): con varias
// instancias de la API, el límite de auth por IP se cuenta una sola vez y
// sobrevive reinicios. Sin dependencia nueva: se implementa la interfaz
// Store de express-rate-limit sobre ioredis, que ya existe.
//
// Cuándo se usa: RATE_LIMIT_STORE=redis lo fuerza, =memory lo apaga; sin
// la variable, se usa Redis solo si REDIS_HOST está definida (en tests no
// lo está y todo queda en memoria, como antes). Si Redis no responde, se
// cae al almacén en memoria de ese limitador durante un enfriamiento y se
// reintenta después: un Redis caído no debe tumbar el login ni dejarlo sin
// límite. Al cambiar de almacén las cuentas no se fusionan (cada uno
// cuenta lo suyo mientras dura la caída), precio aceptado del fallback.
const INCREMENT_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {hits, ttl}
`;

const REDIS_TIMEOUT_MS = 250;
const FALLBACK_COOLDOWN_MS = 30_000;

// Lo mínimo que el almacén necesita de Redis; en tests se inyecta un fake.
export interface RateLimitRedisClient {
  eval(script: string, numKeys: number, key: string, windowMs: number): Promise<unknown>;
  decr(key: string): Promise<unknown>;
  del(key: string): Promise<unknown>;
  get(key: string): Promise<string | null>;
  pttl(key: string): Promise<number>;
}

let sharedClient: Redis | null = null;
let sharedClientErrorLogged = false;

function getSharedClient(): RateLimitRedisClient {
  if (!sharedClient) {
    sharedClient = new Redis({
      ...redisConnectionOptions,
      // Sin cola offline: si Redis no está, el comando falla rápido y el
      // almacén cae a memoria en vez de colgar la petición.
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 1000,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });
    sharedClient.on("error", (error: Error) => {
      if (!sharedClientErrorLogged) {
        sharedClientErrorLogged = true;
        logger.error("[rate-limit] Redis no disponible, usando memoria", error.message);
      }
    });
    sharedClient.on("connect", () => {
      sharedClientErrorLogged = false;
    });
  }
  return sharedClient;
}

export function rateLimitStoreEnabled(): boolean {
  const configured = env("RATE_LIMIT_STORE")?.trim().toLowerCase();
  if (configured === "memory") return false;
  if (configured === "redis") return true;
  return Boolean(env("REDIS_HOST"));
}

export class RedisRateLimitStore implements Store {
  localKeys = false;
  private windowMs = 15 * 60 * 1000;
  private readonly fallback = new MemoryStore();
  private fallbackUntil = 0;
  private readonly enabled: boolean;

  constructor(
    private readonly name: string,
    private readonly client: RateLimitRedisClient | null = null,
    enabled: boolean = rateLimitStoreEnabled(),
  ) {
    this.enabled = enabled;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
    this.fallback.init(options);
  }

  private redis(): RateLimitRedisClient | null {
    if (!this.enabled || Date.now() < this.fallbackUntil) return null;
    return this.client ?? getSharedClient();
  }

  private key(key: string): string {
    return `repairops:ratelimit:${this.name}:${key}`;
  }

  private enterFallback(error: unknown): void {
    this.fallbackUntil = Date.now() + FALLBACK_COOLDOWN_MS;
    logger.error(
      `[rate-limit] Fallo de Redis en ${this.name}, memoria por ${FALLBACK_COOLDOWN_MS / 1000}s`,
      error instanceof Error ? error.message : error,
    );
  }

  private async withTimeout<T>(promise: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error("timeout de Redis")), REDIS_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const redis = this.redis();
    if (!redis) return this.fallback.increment(key);
    try {
      const result = (await this.withTimeout(
        redis.eval(INCREMENT_SCRIPT, 1, this.key(key), this.windowMs),
      )) as [number, number];
      const [totalHits, ttlMs] = result;
      return { totalHits, resetTime: new Date(Date.now() + ttlMs) };
    } catch (error) {
      this.enterFallback(error);
      return this.fallback.increment(key);
    }
  }

  async decrement(key: string): Promise<void> {
    const redis = this.redis();
    if (!redis) return this.fallback.decrement(key);
    try {
      await this.withTimeout(redis.decr(this.key(key)));
    } catch {
      await this.fallback.decrement(key);
    }
  }

  async resetKey(key: string): Promise<void> {
    await this.fallback.resetKey(key);
    const redis = this.redis();
    if (!redis) return;
    try {
      await this.withTimeout(redis.del(this.key(key)));
    } catch {
      // Best-effort: la clave vence sola con la ventana.
    }
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const redis = this.redis();
    if (!redis) return this.fallback.get(key);
    try {
      const [value, ttlMs] = await Promise.all([
        this.withTimeout(redis.get(this.key(key))),
        this.withTimeout(redis.pttl(this.key(key))),
      ]);
      if (value === null) return undefined;
      return {
        totalHits: Number(value),
        resetTime: new Date(Date.now() + Math.max(ttlMs, 0)),
      };
    } catch {
      return this.fallback.get(key);
    }
  }
}
