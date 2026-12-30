import { afterEach, describe, expect, it, vi } from "vitest";

/** Los archivos de prueba comparten módulos ya cargados: otro puede haber sustituido el cliente. */
vi.doUnmock("../../../../src/identity/auth/clients/resend.client.js");
vi.resetModules();
const { logger } = await import("../../../../src/core/logging/logger.js");
const { sendBillingNoticeEmail } =
  await import("../../../../src/identity/auth/clients/resend.client.js");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("resend.client", () => {
  it("un envío que no responde se corta a los 10 s y queda registrado", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("RESEND_FROM_EMAIL", "avisos@example.com");
    const expired = AbortSignal.abort();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(expired);
    vi.stubGlobal(
      "fetch",
      (_url: string, { signal }: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          if (signal?.aborted) reject(new Error("abortado"));
        }),
    );
    const logged = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await sendBillingNoticeEmail({
      to: "owner@example.com",
      firstName: "Ana",
      subject: "Aviso",
      message: "Texto",
      action: null,
    });

    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(logged).toHaveBeenCalled();
  }, 5_000);
});
