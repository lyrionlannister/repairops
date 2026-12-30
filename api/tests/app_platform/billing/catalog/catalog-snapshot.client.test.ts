import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogSnapshotClient } from "../../../../src/app_platform/billing/catalog/catalog-snapshot.client.js";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  for (const name of [
    "PAYMENTS_API_URL",
    "PAYMENTS_API_KEY",
    "PAYMENTS_RABBITMQ_URL",
    "INVOICING_RABBITMQ_URL",
    "CATALOG_RABBITMQ_URL",
  ]) {
    vi.stubEnv(name, "x");
  }
  vi.stubEnv("CATALOG_API_URL", "http://catalog.test");
  vi.stubEnv("CATALOG_API_KEY", "clave-de-prueba");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("CatalogSnapshotClient", () => {
  it("pide la foto con la clave en X-Api-Key, sin seguir redirecciones", async () => {
    fetchMock.mockResolvedValue(Response.json({ applications: [1], items: [] }));
    expect(await new CatalogSnapshotClient().fetch()).toEqual({ applications: [1], items: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://catalog.test/v1/snapshot");
    expect(init).toMatchObject({ redirect: "error", headers: { "X-Api-Key": "clave-de-prueba" } });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("un estado de error o un sobre sin listas falla sin mostrar la clave", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 401 }));
    await expect(new CatalogSnapshotClient().fetch()).rejects.toThrow(/401/);
    fetchMock.mockResolvedValueOnce(Response.json({ items: [] }));
    const error = await new CatalogSnapshotClient().fetch().catch((e: Error) => e);
    expect(String(error)).toMatch(/applications/);
    expect(String(error)).not.toContain("clave-de-prueba");
  });
});
