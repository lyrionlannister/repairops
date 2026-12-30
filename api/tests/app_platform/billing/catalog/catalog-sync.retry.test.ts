import "reflect-metadata";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { CatalogDao } from "../../../../src/app_platform/billing/daos/catalog.dao.js";
import type { CatalogApplicationDao } from "../../../../src/app_platform/billing/daos/catalog-application.dao.js";
import type { PlanDao } from "../../../../src/app_platform/billing/daos/plan.dao.js";
import type { BillingMessaging } from "../../../../src/app_platform/billing/messaging/billing-messaging.js";

const waits = vi.hoisted(() => [] as number[]);
vi.mock("../../../../src/app_platform/billing/messaging/pause.js", () => ({
  pause: async (ms: number) => {
    waits.push(ms);
    await new Promise((resolve) => setImmediate(resolve));
  },
}));

/** Los archivos de prueba comparten módulos ya cargados: sin reiniciarlos el mock no aplica. */
vi.resetModules();
const { CatalogSyncService } =
  await import("../../../../src/app_platform/billing/catalog/catalog-sync.service.js");

describe("CatalogSyncService: reintento al arrancar", () => {
  beforeAll(() => {
    for (const name of [
      "PAYMENTS_API_URL",
      "PAYMENTS_API_KEY",
      "PAYMENTS_RABBITMQ_URL",
      "INVOICING_RABBITMQ_URL",
      "CATALOG_API_URL",
      "CATALOG_API_KEY",
      "CATALOG_RABBITMQ_URL",
    ]) {
      vi.stubEnv(name, "test");
    }
    vi.stubEnv("CATALOG_SNAPSHOT_MINUTES", "15");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("reintenta de 5 a 60 s mientras no hay copia y después vuelve al ciclo normal", async () => {
    let attempts = 0;
    const fetch = vi.fn(async () => {
      attempts += 1;
      throw new TypeError("fetch failed");
    });
    const service = new CatalogSyncService(
      {
        application: async () => (attempts >= 7 ? { name: "repairops" } : null),
      } as unknown as CatalogDao,
      {
        saveIfNewer: async () => true,
      } as unknown as CatalogApplicationDao,
      {} as PlanDao,
      { fetch },
      { catalog: { consume: () => undefined } } as unknown as BillingMessaging,
    );
    service.start();
    await vi.waitFor(() => expect(waits.length).toBeGreaterThanOrEqual(8));
    await service.stop();

    expect(waits.slice(0, 8)).toEqual([
      5_000, 10_000, 20_000, 40_000, 60_000, 60_000, 900_000, 900_000,
    ]);
  });
});
