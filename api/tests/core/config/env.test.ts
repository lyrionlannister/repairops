import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingConfigured, billingEnv } from "../../../src/core/config/env.js";

const REQUIRED = {
  PAYMENTS_API_URL: "http://payments.test",
  PAYMENTS_API_KEY: "test-payments-key",
  PAYMENTS_RABBITMQ_URL: "amqp://payments.test",
  INVOICING_RABBITMQ_URL: "amqp://invoicing.test",
  CATALOG_API_URL: "http://catalog.test",
  CATALOG_API_KEY: "test-catalog-key",
  CATALOG_RABBITMQ_URL: "amqp://catalog.test",
};

beforeEach(() => {
  for (const [name, value] of Object.entries(REQUIRED)) vi.stubEnv(name, value);
  vi.stubEnv("CATALOG_SNAPSHOT_MINUTES", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("billingEnv", () => {
  it("devuelve la configuración con 15 minutos de foto por defecto", () => {
    expect(billingEnv()).toEqual({
      paymentsApiUrl: "http://payments.test",
      paymentsApiKey: "test-payments-key",
      paymentsRabbitUrl: "amqp://payments.test",
      invoicingRabbitUrl: "amqp://invoicing.test",
      catalogApiUrl: "http://catalog.test",
      catalogApiKey: "test-catalog-key",
      catalogRabbitUrl: "amqp://catalog.test",
      catalogSnapshotMinutes: 15,
    });
  });

  it("respeta CATALOG_SNAPSHOT_MINUTES", () => {
    vi.stubEnv("CATALOG_SNAPSHOT_MINUTES", "30");

    expect(billingEnv().catalogSnapshotMinutes).toBe(30);
  });

  it.each(["abc", "0", "-5", "1.5", "1441"])("rechaza CATALOG_SNAPSHOT_MINUTES=%s", (value) => {
    vi.stubEnv("CATALOG_SNAPSHOT_MINUTES", value);

    expect(() => billingEnv()).toThrow("CATALOG_SNAPSHOT_MINUTES");
    expect(billingConfigured()).toBe(false);
  });

  it.each(Object.keys(REQUIRED))("nombra %s cuando falta", (name) => {
    vi.stubEnv(name, undefined);

    expect(() => billingEnv()).toThrow(name);
  });
});

describe("billingConfigured", () => {
  it("es true con todas las variables", () => {
    expect(billingConfigured()).toBe(true);
  });

  it.each(Object.keys(REQUIRED))("es false, sin lanzar, cuando %s está vacía", (name) => {
    vi.stubEnv(name, "");

    expect(billingConfigured()).toBe(false);
  });
});
