import { describe, expect, it, vi, afterEach } from "vitest";
import { WhatsappAccountService } from "../../../../src/messaging/whatsapp/services/whatsapp-account.service.js";
import type { WhatsappAccountDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-account.dao.js";
import type { WhatsappPlatformAccountService } from "../../../../src/messaging/whatsapp/services/whatsapp-platform-account.service.js";
import type { WhatsappAccount } from "../../../../src/messaging/whatsapp/entities/whatsapp-account.entity.js";
import { WhatsappGraphApiError } from "../../../../src/messaging/whatsapp/clients/graph-http.js";
import { hashVerifyToken } from "../../../../src/messaging/whatsapp/utils/verify-signature.js";
import { mockEntity } from "../../../support/mock-entity.js";

function makeDao() {
  return {
    getOrCreateForTenant: vi.fn(),
    connectOwnAccount: vi.fn(),
    update: vi.fn(),
  } as unknown as WhatsappAccountDao;
}

function makePlatformService(displayPhoneNumber: string | null = "5215500000000") {
  return {
    getDisplayPhoneNumber: vi.fn().mockResolvedValue(displayPhoneNumber),
  } as unknown as WhatsappPlatformAccountService;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("WhatsappAccountService.getOrCreateForTenant", () => {
  it("crea la fila del taller en la cuenta de plataforma, sin credenciales", async () => {
    const dao = makeDao();
    vi.mocked(dao.getOrCreateForTenant).mockResolvedValue(
      mockEntity<WhatsappAccount>({ id: "wa-1" }),
    );

    await new WhatsappAccountService(dao, makePlatformService()).getOrCreateForTenant();

    expect(dao.getOrCreateForTenant).toHaveBeenCalledWith();
  });
});

describe("WhatsappAccountService.connectOwnAccount", () => {
  const dto = {
    wabaId: "waba-own",
    phoneNumberId: "phone-own",
    accessToken: "token-own",
    appId: "app-own",
    appSecret: "secreto-own",
    webhookVerifyToken: "verify-token-propio-123",
  };

  it("valida en Meta, suscribe la app a la WABA y guarda secretos sin el verify token en claro", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "phone-own" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ display_phone_number: "+52 1 55 1234 5678" }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const dao = makeDao();
    vi.mocked(dao.connectOwnAccount).mockResolvedValue(
      mockEntity<WhatsappAccount>({ id: "wa-1", ownedByPlatform: false }),
    );

    const result = await new WhatsappAccountService(dao, makePlatformService()).connectOwnAccount(
      dto,
    );

    expect(result.ownedByPlatform).toBe(false);
    expect(fetchMock.mock.calls[2][0]).toContain("/waba-own/subscribed_apps");
    expect(dao.connectOwnAccount).toHaveBeenCalledWith({
      wabaId: "waba-own",
      phoneNumberId: "phone-own",
      accessToken: "token-own",
      appId: "app-own",
      appSecret: "secreto-own",
      webhookVerifyTokenHash: hashVerifyToken("verify-token-propio-123"),
      displayPhoneNumber: "5215512345678",
    });
  });

  it("si Meta rechaza las credenciales no toca la cuenta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "Invalid OAuth access token" } }),
      }),
    );
    const dao = makeDao();

    await expect(
      new WhatsappAccountService(dao, makePlatformService()).connectOwnAccount(dto),
    ).rejects.toThrow(WhatsappGraphApiError);
    expect(dao.connectOwnAccount).not.toHaveBeenCalled();
    expect(dao.getOrCreateForTenant).not.toHaveBeenCalled();
  });
});

describe("WhatsappAccountService.getDisplayPhoneNumber", () => {
  it("un taller en la cuenta de plataforma usa el número de la plataforma", async () => {
    const dao = makeDao();
    vi.mocked(dao.getOrCreateForTenant).mockResolvedValue(
      mockEntity<WhatsappAccount>({ id: "wa-1", ownedByPlatform: true }),
    );
    const platform = makePlatformService("5215511112222");

    await expect(new WhatsappAccountService(dao, platform).getDisplayPhoneNumber()).resolves.toBe(
      "5215511112222",
    );
    expect(platform.getDisplayPhoneNumber).toHaveBeenCalledOnce();
  });

  it("cuenta propia: consulta Meta una vez y guarda el número", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue({
          ok: true,
          json: async () => ({ display_phone_number: "+52 1 55 1234 5678" }),
        }),
    );
    const dao = makeDao();
    vi.mocked(dao.getOrCreateForTenant).mockResolvedValue(
      mockEntity<WhatsappAccount>({
        id: "wa-1",
        ownedByPlatform: false,
        phoneNumberId: "phone-own",
        accessToken: "token-own",
        displayPhoneNumber: null,
      }),
    );

    await expect(
      new WhatsappAccountService(dao, makePlatformService()).getDisplayPhoneNumber(),
    ).resolves.toBe("5215512345678");
    expect(dao.update).toHaveBeenCalledWith("wa-1", { displayPhoneNumber: "5215512345678" });
  });

  it("cuenta propia con número guardado no llama a Meta", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const dao = makeDao();
    vi.mocked(dao.getOrCreateForTenant).mockResolvedValue(
      mockEntity<WhatsappAccount>({
        id: "wa-1",
        ownedByPlatform: false,
        displayPhoneNumber: "5215512345678",
      }),
    );

    await expect(
      new WhatsappAccountService(dao, makePlatformService()).getDisplayPhoneNumber(),
    ).resolves.toBe("5215512345678");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("si no se puede preparar la cuenta devuelve null en vez de romper la nota", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const dao = makeDao();
    vi.mocked(dao.getOrCreateForTenant).mockRejectedValue(new Error("db caida"));

    await expect(
      new WhatsappAccountService(dao, makePlatformService()).getDisplayPhoneNumber(),
    ).resolves.toBeNull();
  });
});
