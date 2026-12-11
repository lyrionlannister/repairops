import { singleton } from "tsyringe";
import AppDataSource from "../../../core/config/data-source.js";
import { optionalEnvNumber } from "../../../core/config/env.js";
import { redisClient } from "../../../core/config/redis-client.js";

export interface DependencyCheck {
  name: string;
  run: () => Promise<void>;
}

export interface DependencyStatus {
  status: "ok" | "error";
  latencyMs: number;
}

export interface HealthReport {
  status: "healthy" | "unhealthy";
  checks: Record<string, DependencyStatus>;
}

// Timeout por dependencia: si Postgres o Redis no responden en este tiempo,
// el health reporta error en vez de colgar al monitor que lo consulta.
export const DEFAULT_HEALTH_CHECK_TIMEOUT_MS = 2000;

async function runWithTimeout(
  check: DependencyCheck,
  timeoutMs: number,
): Promise<DependencyStatus> {
  const startedAt = Date.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      check.run(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout tras ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
    return { status: "ok", latencyMs: Date.now() - startedAt };
  } catch {
    // Sin detalle del error: /health es público y no debe revelar hosts,
    // credenciales ni mensajes internos. El detalle queda en los logs de
    // cada cliente (TypeORM/ioredis ya registran sus errores de conexión).
    return { status: "error", latencyMs: Date.now() - startedAt };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runHealthChecks(
  checks: readonly DependencyCheck[],
  timeoutMs: number,
): Promise<HealthReport> {
  const results = await Promise.all(
    checks.map(async (check) => [check.name, await runWithTimeout(check, timeoutMs)] as const),
  );
  const byName = Object.fromEntries(results);
  const healthy = results.every(([, result]) => result.status === "ok");
  return { status: healthy ? "healthy" : "unhealthy", checks: byName };
}

@singleton()
export class HealthService {
  async check(): Promise<HealthReport> {
    const timeoutMs = optionalEnvNumber("HEALTH_CHECK_TIMEOUT_MS", DEFAULT_HEALTH_CHECK_TIMEOUT_MS);
    return runHealthChecks(
      [
        {
          name: "database",
          run: async () => {
            await AppDataSource.query("SELECT 1");
          },
        },
        {
          name: "redis",
          run: async () => {
            // ioredis encola comandos si no hay conexión; el timeout de
            // runWithTimeout es lo que convierte eso en error a tiempo.
            await redisClient.ping();
          },
        },
      ],
      timeoutMs,
    );
  }
}
