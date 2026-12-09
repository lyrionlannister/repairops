import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { WhatsappAccountService } from "../../../../src/messaging/whatsapp-official/services/whatsapp-account.service.js";
import type { WhatsappAccountDao } from "../../../../src/messaging/whatsapp-official/daos/whatsapp-account.dao.js";
import type { WhatsappTemplateCatalogEntryDao } from "../../../../src/messaging/whatsapp-official/daos/whatsapp-template-catalog-entry.dao.js";
import type { WhatsappAccount } from "../../../../src/messaging/whatsapp-official/entities/whatsapp-account.entity.js";
import { WhatsappGraphApiError } from "../../../../src/messaging/whatsapp-official/clients/whatsapp-graph.client.js";
import { mockEntity } from "../../../support/mock-entity.js";

function makeDao() {
  return {
    getOrCreateForTenant: vi.fn(),
    connectOwnAccount: vi.fn(),
  } as unknown as WhatsappAccountDao;
}

function makeCatalogDao() {
  return {
    copySystemToTenant: vi.fn().mockResolvedValue([]),
  } as unknown as WhatsappTemplateCatalogEntryDao;
}

describe("WhatsappAccountService.getOrCreateForTenant", () => {
  beforeEach(() => {
    process.env.WHATSAPP_PILOT_WABA_ID = "waba-123";
    process.env.WHATSAPP_PILOT_PHONE_NUMBER_ID = "phone-123";
    process.env.WHATSAPP_PILOT_ACCESS_TOKEN = "token-123";
  });

  it("seeds the pilot account from env vars", async () => {
    const dao = makeDao();
    const catalogDao = makeCatalogDao();
    vi.mocked(dao.getOrCreateForTenant).mockResolvedValue(mockEntity<WhatsappAccount>({ id: "wa-1" }));

    const service = new WhatsappAccountService(dao, catalogDao);
    await service.getOrCreateForTenant();

    expect(dao.getOrCreateForTenant).toHaveBeenCalledWith({
      wabaId: "waba-123",
      phoneNumberId: "phone-123",
      accessToken: "token-123",
      ownedByPlatform: true,
    });
  });

  it("throws if a pilot env var is missing", async () => {
    delete process.env.WHATSAPP_PILOT_WABA_ID;
    const dao = makeDao();
    const catalogDao = makeCatalogDao();
    const service = new WhatsappAccountService(dao, catalogDao);

    await expect(service.getOrCreateForTenant()).rejects.toThrow(
      "Falta la variable de entorno WHATSAPP_PILOT_WABA_ID",
    );
  });
});

describe("WhatsappAccountService.connectOwnAccount", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const dto = { wabaId: "waba-own", phoneNumberId: "phone-own", accessToken: "token-own" };

  it("verifies credentials against Meta before touching the DAO", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "phone-own" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ display_phone_number: "+52 1 55 1234 5678" }) });
    vi.stubGlobal("fetch", fetchMock);

    const dao = makeDao();
    const catalogDao = makeCatalogDao();
    vi.mocked(dao.connectOwnAccount).mockResolvedValue(
      mockEntity<WhatsappAccount>({ id: "wa-1", ownedByPlatform: false }),
    );

    const service = new WhatsappAccountService(dao, catalogDao);
    const result = await service.connectOwnAccount(dto);

    expect(result.ownedByPlatform).toBe(false);
    expect(dao.connectOwnAccount).toHaveBeenCalledWith({ ...dto, displayPhoneNumber: "5215512345678" });
    expect(catalogDao.copySystemToTenant).toHaveBeenCalledOnce();
  });

  it("never calls the DAO when Meta rejects the credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "Invalid OAuth access token" } }),
      }),
    );

    const dao = makeDao();
    const catalogDao = makeCatalogDao();
    const service = new WhatsappAccountService(dao, catalogDao);

    await expect(service.connectOwnAccount(dto)).rejects.toThrow(WhatsappGraphApiError);
    expect(dao.connectOwnAccount).not.toHaveBeenCalled();
    expect(catalogDao.copySystemToTenant).not.toHaveBeenCalled();
  });
});

describe("WhatsappAccountService.getDisplayPhoneNumber", () => {
  beforeEach(() => {
    process.env.WHATSAPP_PILOT_WABA_ID = "waba-123";
    process.env.WHATSAPP_PILOT_PHONE_NUMBER_ID = "phone-123";
    process.env.WHATSAPP_PILOT_ACCESS_TOKEN = "token-123";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const makeDaoWithUpdate = () =>
    ({ getOrCreateForTenant: vi.fn(), update: vi.fn() }) as unknown as WhatsappAccountDao;

  it("un taller que nunca abrió WhatsApp recibe la cuenta piloto y el número del QR", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ display_phone_number: "+52 1 55 1234 5678" }) }),
    );
    const dao = makeDaoWithUpdate();
    vi.mocked(dao.getOrCreateForTenant).mockResolvedValue(
      mockEntity<WhatsappAccount>({ id: "wa-1", phoneNumberId: "phone-123", accessToken: "token-123", displayPhoneNumber: null }),
    );

    const service = new WhatsappAccountService(dao, makeCatalogDao());

    await expect(service.getDisplayPhoneNumber()).resolves.toBe("5215512345678");
    expect(dao.getOrCreateForTenant).toHaveBeenCalledWith(expect.objectContaining({ ownedByPlatform: true }));
    expect(dao.update).toHaveBeenCalledWith("wa-1", { displayPhoneNumber: "5215512345678" });
  });

  it("usa el número ya guardado sin llamar a Meta", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const dao = makeDaoWithUpdate();
    vi.mocked(dao.getOrCreateForTenant).mockResolvedValue(
      mockEntity<WhatsappAccount>({ id: "wa-1", displayPhoneNumber: "5215512345678" }),
    );

    const service = new WhatsappAccountService(dao, makeCatalogDao());

    await expect(service.getDisplayPhoneNumber()).resolves.toBe("5215512345678");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sin configuración piloto devuelve null en vez de romper la impresión de la nota", async () => {
    delete process.env.WHATSAPP_PILOT_ACCESS_TOKEN;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const dao = makeDaoWithUpdate();

    const service = new WhatsappAccountService(dao, makeCatalogDao());

    await expect(service.getDisplayPhoneNumber()).resolves.toBeNull();
    expect(dao.getOrCreateForTenant).not.toHaveBeenCalled();
  });
});
