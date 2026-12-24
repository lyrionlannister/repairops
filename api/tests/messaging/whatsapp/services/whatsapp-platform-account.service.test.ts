import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsappPlatformAccountService } from "../../../../src/messaging/whatsapp/services/whatsapp-platform-account.service.js";
import type { WhatsappPlatformAccountDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-platform-account.dao.js";
import type { WhatsappPlatformAccount } from "../../../../src/messaging/whatsapp/entities/whatsapp-platform-account.entity.js";
import { WhatsappGraphApiError } from "../../../../src/messaging/whatsapp/clients/graph-http.js";
import { hashVerifyToken } from "../../../../src/messaging/whatsapp/utils/verify-signature.js";

const ENV_KEYS = [
  "WHATSAPP_PILOT_WABA_ID",
  "WHATSAPP_PILOT_PHONE_NUMBER_ID",
  "WHATSAPP_PILOT_ACCESS_TOKEN",
  "WHATSAPP_APP_SECRET",
  "WHATSAPP_WEBHOOK_VERIFY_TOKEN",
] as const;
const savedEnv: Partial<Record<string, string | undefined>> = {};

function makeDao(initial: Partial<WhatsappPlatformAccount> | null) {
  let row = initial ? ({ ...initial } as WhatsappPlatformAccount) : null;
  return {
    find: vi.fn(async () => row),
    save: vi.fn(async (data: Partial<WhatsappPlatformAccount>) => {
      row = { ...(row ?? {}), ...data } as WhatsappPlatformAccount;
      return row;
    }),
  } as unknown as WhatsappPlatformAccountDao;
}

const stored = {
  wabaId: "waba-p",
  phoneNumberId: "phone-p",
  accessToken: "token-p",
  appId: "app-p",
  appSecret: "secreto-p",
  webhookVerifyTokenHash: hashVerifyToken("verify-p"),
  displayPhoneNumber: "5215500000000",
};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  vi.unstubAllGlobals();
});

describe("WhatsappPlatformAccountService.find", () => {
  it("sin fila ni variables de entorno no hay cuenta", async () => {
    expect(await new WhatsappPlatformAccountService(makeDao(null)).find()).toBeNull();
  });

  it("sin fila crea la cuenta una vez desde WHATSAPP_PILOT_*", async () => {
    process.env.WHATSAPP_PILOT_WABA_ID = "waba-env";
    process.env.WHATSAPP_PILOT_PHONE_NUMBER_ID = "phone-env";
    process.env.WHATSAPP_PILOT_ACCESS_TOKEN = "token-env";
    process.env.WHATSAPP_APP_SECRET = "secreto-env";
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "verify-env";
    const dao = makeDao(null);

    const account = await new WhatsappPlatformAccountService(dao).find();

    expect(account).toMatchObject({
      wabaId: "waba-env",
      phoneNumberId: "phone-env",
      accessToken: "token-env",
      appSecret: "secreto-env",
      webhookVerifyTokenHash: hashVerifyToken("verify-env"),
    });
  });

  it("con fila existente la base manda sobre las variables de entorno", async () => {
    process.env.WHATSAPP_PILOT_WABA_ID = "waba-env";
    const dao = makeDao(stored);
    expect((await new WhatsappPlatformAccountService(dao).find())?.wabaId).toBe("waba-p");
    expect(dao.save).not.toHaveBeenCalled();
  });
});

describe("WhatsappPlatformAccountService.fillMissingSecretsFromEnv", () => {
  it("completa solo los secretos que faltan, sin pisar los capturados", async () => {
    process.env.WHATSAPP_APP_SECRET = "secreto-env";
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "verify-env";
    const dao = makeDao({ ...stored, appSecret: null });

    await new WhatsappPlatformAccountService(dao).fillMissingSecretsFromEnv();

    expect(dao.save).toHaveBeenCalledWith({ appSecret: "secreto-env" });
  });
});

describe("WhatsappPlatformAccountService.view", () => {
  it("nunca devuelve secretos, solo cuáles están guardados", async () => {
    const view = await new WhatsappPlatformAccountService(makeDao(stored)).view();

    expect(view).toEqual({
      wabaId: "waba-p",
      phoneNumberId: "phone-p",
      appId: "app-p",
      displayPhoneNumber: "5215500000000",
      secretKeys: ["accessToken", "appSecret", "webhookVerifyToken"],
    });
    expect(JSON.stringify(view)).not.toContain("token-p");
    expect(JSON.stringify(view)).not.toContain("secreto-p");
  });
});

describe("WhatsappPlatformAccountService.update", () => {
  it("rota solo los secretos enviados y conserva los omitidos, sin llamar a Meta", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const dao = makeDao(stored);

    await new WhatsappPlatformAccountService(dao).update({ appSecret: "secreto-nuevo", appId: "app-nueva" });

    expect(fetchMock).not.toHaveBeenCalled();
    const saved = await dao.find();
    expect(saved).toMatchObject({
      accessToken: "token-p",
      appSecret: "secreto-nuevo",
      appId: "app-nueva",
      webhookVerifyTokenHash: hashVerifyToken("verify-p"),
    });
  });

  it("si cambia el token valida en Meta antes de guardar y reinicia el número visible", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "phone-p" }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [] }) }),
    );
    const dao = makeDao(stored);

    await new WhatsappPlatformAccountService(dao).update({ accessToken: "token-nuevo" });

    expect(await dao.find()).toMatchObject({ accessToken: "token-nuevo", displayPhoneNumber: null });
  });

  it("si Meta rechaza el token no guarda nada", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "Invalid OAuth access token" } }),
      }),
    );
    const dao = makeDao(stored);

    await expect(
      new WhatsappPlatformAccountService(dao).update({ accessToken: "token-malo" }),
    ).rejects.toThrow(WhatsappGraphApiError);
    expect(dao.save).not.toHaveBeenCalled();
  });

  it("la primera vez exige cuenta, número y token", async () => {
    await expect(
      new WhatsappPlatformAccountService(makeDao(null)).update({ wabaId: "waba-x" }),
    ).rejects.toThrow("Cuenta, número y token son obligatorios la primera vez");
  });
});
