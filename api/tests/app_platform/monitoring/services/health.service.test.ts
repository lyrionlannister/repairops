import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { HealthController } from "../../../../src/app_platform/monitoring/controllers/health.controller.js";
import {
  runHealthChecks,
  type HealthReport,
} from "../../../../src/app_platform/monitoring/services/health.service.js";

// /health debe decir la verdad: 200 solo si Postgres y Redis responden.
// Antes respondía "healthy" siempre, así que una caída de dependencias se
// detectaba por fuera y no por el monitor.
describe("runHealthChecks", () => {
  it("reporta healthy cuando todas las dependencias responden", async () => {
    const report = await runHealthChecks(
      [
        { name: "database", run: async () => undefined },
        { name: "redis", run: async () => undefined },
      ],
      1000,
    );

    expect(report.status).toBe("healthy");
    expect(report.checks.database.status).toBe("ok");
    expect(report.checks.redis.status).toBe("ok");
    expect(report.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("reporta unhealthy si una dependencia falla, sin filtrar el error", async () => {
    const report = await runHealthChecks(
      [
        { name: "database", run: async () => undefined },
        {
          name: "redis",
          run: async () => {
            throw new Error("connect ECONNREFUSED 10.0.0.5:6379");
          },
        },
      ],
      1000,
    );

    expect(report.status).toBe("unhealthy");
    expect(report.checks.database.status).toBe("ok");
    expect(report.checks.redis.status).toBe("error");
    expect(JSON.stringify(report)).not.toContain("10.0.0.5");
  });

  it("reporta error si una dependencia no responde dentro del timeout", async () => {
    const report = await runHealthChecks(
      [{ name: "database", run: () => new Promise<void>(() => undefined) }],
      20,
    );

    expect(report.status).toBe("unhealthy");
    expect(report.checks.database.status).toBe("error");
  });
});

describe("HealthController", () => {
  const makeRes = () => {
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    return res;
  };

  it("responde 200 cuando el reporte es healthy", async () => {
    const report: HealthReport = {
      status: "healthy",
      checks: { database: { status: "ok", latencyMs: 1 } },
    };
    const controller = new HealthController({
      check: async () => report,
    });
    const res = makeRes();

    await controller.check({} as Request, res);

    expect(res.status).toHaveBeenCalledWith(200);
    // Respuesta mínima pública (OWASP B6): sin detalle por dependencia.
    expect(res.json).toHaveBeenCalledWith({ status: "ok" });
  });

  it("responde 503 cuando el reporte es unhealthy", async () => {
    const report: HealthReport = {
      status: "unhealthy",
      checks: { redis: { status: "error", latencyMs: 2000 } },
    };
    const controller = new HealthController({
      check: async () => report,
    });
    const res = makeRes();

    await controller.check({} as Request, res);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ status: "error" });
  });
});
