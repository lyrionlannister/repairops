import { vi } from "vitest";

// Mismo motivo que stripe-client.mock.ts (pool vmThreads: un objeto
// compartido). Solo se reemplazan las funciones que salen a la red; las
// puras (firma de integridad, checksum de eventos, URL de Web Checkout) se
// prueban reales. Registro:
//   vi.mock(".../src/app_platform/billing/clients/wompi.client.js", async (importOriginal) => ({
//     ...(await importOriginal()),
//     ...(await import(".../support/wompi-client.mock.js")).wompiClientNetworkMock,
//   }));
export const wompiClientNetworkMock = {
  getAcceptanceTokens: vi.fn().mockResolvedValue({
    acceptanceToken: "acc_test",
    acceptancePermalink: "https://wompi.test/terminos.pdf",
    personalDataAuthToken: "auth_test",
    personalDataAuthPermalink: "https://wompi.test/datos.pdf",
  }),
  getTokenizationKey: vi.fn().mockResolvedValue("llave-de-cifrado"),
  createPaymentSource: vi.fn().mockResolvedValue({ id: 3891, status: "AVAILABLE" }),
  getPaymentSource: vi.fn(),
  createSourceTransaction: vi.fn(),
  findTransactionsByReference: vi.fn().mockResolvedValue([]),
};

// Variables de Wompi solo para pruebas: nunca llaves reales.
export function setWompiTestEnv(): void {
  process.env.WOMPI_PUBLIC_KEY ??= "pub_test_repairops";
  process.env.WOMPI_PRIVATE_KEY ??= "prv_test_repairops";
  process.env.WOMPI_INTEGRITY_SECRET ??= "test_integrity_repairops";
  process.env.WOMPI_EVENTS_SECRET ??= "test_events_repairops";
}

export async function wompiClientModuleMock(importOriginal: <T>() => Promise<T>): Promise<object> {
  return { ...(await importOriginal<object>()), ...wompiClientNetworkMock };
}
