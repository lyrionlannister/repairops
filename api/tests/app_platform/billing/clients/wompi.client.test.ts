import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  integritySignature,
  isValidEventChecksum,
  webCheckoutUrl,
  type WompiEvent,
} from "../../../../src/app_platform/billing/clients/wompi.client.js";

describe("wompi.client: firma de integridad", () => {
  it("coincide con el ejemplo de la documentación de Wompi", () => {
    process.env.WOMPI_INTEGRITY_SECRET = "prod_integrity_Z5mMke9x0k8gpErbDqwrJXMqsI6SFli6";
    expect(integritySignature("sk8-438k4-xmxm392-sn2m", "2490000", "COP")).toBe(
      "37c8407747e595535433ef8f6a811d853cd943046624a0ec04662b17bbf33bf5",
    );
  });
});

describe("wompi.client: checksum de eventos", () => {
  const secret = "prod_events_XXXXXXXXXX";
  const event = (checksum: string, status = "FAILED"): WompiEvent => ({
    event: "transaction.updated",
    data: { transaction: { id: "7ee824ed-6450-49d8-8b4c-cca181414f5f", status, amount: 10 } },
    environment: "prod",
    signature: {
      properties: ["transaction.id", "transaction.status", "transaction.amount"],
      checksum,
    },
    timestamp: 1781055385651,
    sent_at: "2026-12-08T00:00:00.000Z",
  });

  // Fórmula documentada: valores de signature.properties (en orden) +
  // timestamp + secreto de eventos, SHA256 en hex.
  const valid = createHash("sha256")
    .update(`7ee824ed-6450-49d8-8b4c-cca181414f5fFAILED101781055385651${secret}`)
    .digest("hex");

  it("acepta un evento firmado con la fórmula de Wompi", () => {
    expect(isValidEventChecksum(event(valid), secret)).toBe(true);
  });

  it("acepta el checksum en mayúsculas", () => {
    expect(isValidEventChecksum(event(valid.toUpperCase()), secret)).toBe(true);
  });

  it("rechaza un evento alterado, otro secreto o una firma malformada", () => {
    expect(isValidEventChecksum(event(valid, "APPROVED"), secret)).toBe(false);
    expect(isValidEventChecksum(event(valid), "otro_secreto")).toBe(false);
    expect(isValidEventChecksum(event("abc"), secret)).toBe(false);
    expect(
      isValidEventChecksum({ ...event(valid), signature: undefined } as unknown as WompiEvent, secret),
    ).toBe(false);
  });

  it("usa las properties del propio evento, no una lista fija", () => {
    const custom: WompiEvent = {
      ...event(""),
      signature: { properties: ["transaction.status"], checksum: "" },
    };
    custom.signature.checksum = createHash("sha256")
      .update(`FAILED${custom.timestamp}${secret}`)
      .digest("hex");
    expect(isValidEventChecksum(custom, secret)).toBe(true);
  });
});

describe("wompi.client: Web Checkout", () => {
  beforeAll(() => {
    process.env.WOMPI_PUBLIC_KEY = "pub_test_repairops";
    process.env.WOMPI_INTEGRITY_SECRET = "test_integrity_repairops";
  });

  it("firma monto y referencia y omite el correo si no hay", () => {
    const url = new URL(
      webCheckoutUrl({
        reference: "ro_1",
        amountInCents: "5343100",
        currency: "COP",
        redirectUrl: "https://app.local.kaltrafix.co/home?payment=processing",
        customerEmail: null,
      }),
    );
    expect(url.searchParams.get("amount-in-cents")).toBe("5343100");
    expect(url.searchParams.get("signature:integrity")).toBe(
      integritySignature("ro_1", "5343100", "COP"),
    );
    expect(url.searchParams.has("customer-data:email")).toBe(false);
  });
});
