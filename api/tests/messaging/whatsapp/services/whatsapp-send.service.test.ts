import { describe, expect, it, vi, afterEach } from "vitest";
import {
  WhatsappSendService,
  WhatsappWindowClosedError,
} from "../../../../src/messaging/whatsapp/services/whatsapp-send.service.js";
import type { WhatsappOutboundMessageDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-outbound-message.dao.js";
import type { WhatsappTemplateStatusDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-template-status.dao.js";
import type { WhatsappTemplateMediaService } from "../../../../src/messaging/whatsapp/services/whatsapp-template-media.service.js";
import type { WhatsappChannel } from "../../../../src/messaging/whatsapp/types/whatsapp-channel.types.js";
import type { WhatsappQuotaService } from "../../../../src/messaging/whatsapp/services/whatsapp-quota.service.js";
import type { WhatsappOutboundMessage } from "../../../../src/messaging/whatsapp/entities/whatsapp-outbound-message.entity.js";
import type { WhatsappAccount } from "../../../../src/messaging/whatsapp/entities/whatsapp-account.entity.js";
import type { WhatsappTemplateStatus } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-status.entity.js";
import type { WhatsappTemplateCatalogEntry } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-catalog-entry.entity.js";
import { mockEntity } from "../../../support/mock-entity.js";

const channel = {
  account: mockEntity<WhatsappAccount>({ id: "acc-1" }),
  credentials: { wabaId: "waba-1", phoneNumberId: "phone-1", accessToken: "token-1", appId: null },
} as WhatsappChannel;


afterEach(() => {
  vi.unstubAllGlobals();
});

const orderReadyEntry = mockEntity<WhatsappTemplateCatalogEntry>({
  id: "entry-1",
  key: "order_ready",
  metaName: "orden_lista_recoger",
  category: "UTILITY",
  language: "es_MX",
  components: [{ type: "BODY", text: "Hola {{nombre}}, tu equipo {{modelo}} ya está listo para recoger en nuestra sucursal." }],
  headerValue: null,
});

function makeDaos() {
  const outboundDao = {
    findByIdempotencyKey: vi.fn(),
    create: vi.fn(),
    reserve: vi.fn(async (data: Partial<WhatsappOutboundMessage>) => mockEntity<WhatsappOutboundMessage>({ id: "out-1", ...data })),
    update: vi.fn(async (_id: string, data: Partial<WhatsappOutboundMessage>) => mockEntity<WhatsappOutboundMessage>({ id: "out-1", ...data })),
  } as unknown as WhatsappOutboundMessageDao;
  const templateStatusDao = {
    findForEntry: vi.fn(),
  } as unknown as WhatsappTemplateStatusDao;
  const mediaService = {
    mediaIdForSend: vi.fn().mockResolvedValue(null),
  } as unknown as WhatsappTemplateMediaService;
  const quotaService = {
    assertCanSend: vi.fn().mockResolvedValue(undefined),
  } as unknown as WhatsappQuotaService;
  return { outboundDao, templateStatusDao, mediaService, quotaService };
}

describe("WhatsappSendService.sendTemplate", () => {
  const send = (deps: ReturnType<typeof makeDaos>, entry: WhatsappTemplateCatalogEntry | null = orderReadyEntry) =>
    new WhatsappSendService(deps.outboundDao, deps.templateStatusDao, deps.mediaService, deps.quotaService).sendTemplate(
      channel,
      entry,
      "order_ready",
      "5215500000000",
      { nombre: "Ana", modelo: "A52" },
      "order-ready:note-1",
    );

  it("bloquea sin llamar a Meta cuando la plantilla no está APPROVED", async () => {
    const deps = makeDaos();
    vi.mocked(deps.outboundDao.findByIdempotencyKey).mockResolvedValue(null);
    vi.mocked(deps.templateStatusDao.findForEntry).mockResolvedValue(mockEntity<WhatsappTemplateStatus>({ status: "PENDING" }));
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await send(deps);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(deps.outboundDao.reserve).toHaveBeenCalledWith(expect.objectContaining({ status: "blocked_not_approved" }));
    expect(result.status).toBe("blocked_not_approved");
  });

  it("reserva la llave antes de llamar a Meta y guarda el id del mensaje", async () => {
    const deps = makeDaos();
    vi.mocked(deps.outboundDao.findByIdempotencyKey).mockResolvedValue(null);
    vi.mocked(deps.templateStatusDao.findForEntry).mockResolvedValue(mockEntity<WhatsappTemplateStatus>({ status: "APPROVED" }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: "wamid-1" }] }) }));

    const result = await send(deps);

    expect(deps.outboundDao.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ status: "sending", idempotencyKey: "order-ready:note-1" }),
    );
    expect(deps.outboundDao.update).toHaveBeenCalledWith("out-1", { status: "sent", metaMessageId: "wamid-1" });
    expect(result.metaMessageId).toBe("wamid-1");
    expect(deps.templateStatusDao.findForEntry).toHaveBeenCalledWith("waba-1", "entry-1");
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).template).toEqual({
      name: "orden_lista_recoger",
      language: { code: "es_MX" },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", parameter_name: "nombre", text: "Ana" },
            { type: "text", parameter_name: "modelo", text: "A52" },
          ],
        },
      ],
    });
  });

  it("si otra llamada ya reservó la llave no vuelve a mandar y devuelve su fila", async () => {
    const deps = makeDaos();
    vi.mocked(deps.outboundDao.findByIdempotencyKey)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(mockEntity<WhatsappOutboundMessage>({ status: "sending" }));
    vi.mocked(deps.templateStatusDao.findForEntry).mockResolvedValue(mockEntity<WhatsappTemplateStatus>({ status: "APPROVED" }));
    vi.mocked(deps.outboundDao.reserve).mockResolvedValue(null);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await send(deps);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.status).toBe("sending");
  });

  it("marca la reserva como failed si Meta rechaza el envío", async () => {
    const deps = makeDaos();
    vi.mocked(deps.outboundDao.findByIdempotencyKey).mockResolvedValue(null);
    vi.mocked(deps.templateStatusDao.findForEntry).mockResolvedValue(mockEntity<WhatsappTemplateStatus>({ status: "APPROVED" }));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Meta caído")));

    const result = await send(deps);

    expect(deps.outboundDao.update).toHaveBeenCalledWith("out-1", { status: "failed", errorMessage: "Meta caído" });
    expect(result.status).toBe("failed");
  });

  it("bloquea sin llamar a Meta cuando la plantilla ya no existe", async () => {
    const deps = makeDaos();
    vi.mocked(deps.outboundDao.findByIdempotencyKey).mockResolvedValue(null);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await send(deps, null);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(deps.templateStatusDao.findForEntry).not.toHaveBeenCalled();
    expect(result.status).toBe("blocked_catalog_missing");
  });

  it("no reenvía cuando la llave ya tiene fila", async () => {
    const deps = makeDaos();
    vi.mocked(deps.outboundDao.findByIdempotencyKey).mockResolvedValue(mockEntity<WhatsappOutboundMessage>({ status: "sent" }));
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await send(deps);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(deps.outboundDao.reserve).not.toHaveBeenCalled();
    expect(result.status).toBe("sent");
  });
});

describe("WhatsappSendService.sendFreeText", () => {
  it("sends via Graph API when the last inbound message was within 24h", async () => {
    const { outboundDao, templateStatusDao, mediaService, quotaService } =
      makeDaos();
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: "wamid-2" }] }) });
    vi.stubGlobal("fetch", fetchMock);

    const service = new WhatsappSendService(
      outboundDao,
      templateStatusDao,
      mediaService,
      quotaService,
    );
    const lastInboundAt = new Date(Date.now() - 60_000);

    await service.sendFreeText(channel, "5215500000000", "hola", lastInboundAt);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/phone-1/messages"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("crea la fila sent para que la cuota la descuente (igual que una plantilla)", async () => {
    const { outboundDao, templateStatusDao, mediaService, quotaService } =
      makeDaos();
    vi.mocked(outboundDao.create).mockResolvedValue(
      mockEntity<WhatsappOutboundMessage>({ status: "sent", metaMessageId: "wamid-2" }),
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: "wamid-2" }] }) });
    vi.stubGlobal("fetch", fetchMock);

    const service = new WhatsappSendService(
      outboundDao,
      templateStatusDao,
      mediaService,
      quotaService,
    );
    const lastInboundAt = new Date(Date.now() - 60_000);

    const result = await service.sendFreeText(
      channel,
      "5215500000000",
      "hola",
      lastInboundAt,
    );

    expect(result).toBe("wamid-2");
    // El gate de cuota corre antes de llamar a Meta.
    expect(vi.mocked(quotaService.assertCanSend).mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[0],
    );
    expect(outboundDao.create).toHaveBeenCalledTimes(1);
    expect(outboundDao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "acc-1",
        catalogKey: "free_text",
        to: "5215500000000",
        status: "sent",
        metaMessageId: "wamid-2",
        errorMessage: null,
      }),
    );
    const idempotencyKey = vi.mocked(outboundDao.create).mock.calls[0][0].idempotencyKey;
    expect(idempotencyKey).toMatch(/^free-text:/);
  });

  it("cada envío a Meta crea su propia fila con idempotencyKey distinto", async () => {
    const { outboundDao, templateStatusDao, mediaService, quotaService } =
      makeDaos();
    vi.mocked(outboundDao.create).mockResolvedValue(
      mockEntity<WhatsappOutboundMessage>({ status: "sent" }),
    );
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: "wamid-3" }] }) }),
    );

    const service = new WhatsappSendService(
      outboundDao,
      templateStatusDao,
      mediaService,
      quotaService,
    );
    const lastInboundAt = new Date(Date.now() - 60_000);

    await service.sendFreeText(channel, "5215500000000", "hola", lastInboundAt);
    await service.sendFreeText(
      channel,
      "5215500000000",
      "hola de nuevo",
      lastInboundAt,
    );

    expect(outboundDao.create).toHaveBeenCalledTimes(2);
    const keys = vi.mocked(outboundDao.create).mock.calls.map((call) => call[0].idempotencyKey);
    expect(new Set(keys).size).toBe(2);
  });

  it("si Meta falla, crea la fila failed con el mismo status que las plantillas y propaga el error", async () => {
    const { outboundDao, templateStatusDao, mediaService, quotaService } =
      makeDaos();
    vi.mocked(outboundDao.create).mockResolvedValue(
      mockEntity<WhatsappOutboundMessage>({ status: "failed" }),
    );
    const fetchMock = vi.fn().mockRejectedValue(new Error("Meta 500"));
    vi.stubGlobal("fetch", fetchMock);

    const service = new WhatsappSendService(
      outboundDao,
      templateStatusDao,
      mediaService,
      quotaService,
    );
    const lastInboundAt = new Date(Date.now() - 60_000);

    await expect(
      service.sendFreeText(channel, "5215500000000", "hola", lastInboundAt),
    ).rejects.toThrow("Meta 500");
    expect(outboundDao.create).toHaveBeenCalledTimes(1);
    expect(outboundDao.create).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "acc-1",
        catalogKey: "free_text",
        status: "failed",
        metaMessageId: null,
        errorMessage: "Meta 500",
      }),
    );
  });

  it("si la cuota no permite enviar, no llama a Meta ni crea fila", async () => {
    const { outboundDao, templateStatusDao, mediaService, quotaService } =
      makeDaos();
    vi.mocked(quotaService.assertCanSend).mockRejectedValue(new Error("Cuota agotada"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const service = new WhatsappSendService(
      outboundDao,
      templateStatusDao,
      mediaService,
      quotaService,
    );
    const lastInboundAt = new Date(Date.now() - 60_000);

    await expect(
      service.sendFreeText(channel, "5215500000000", "hola", lastInboundAt),
    ).rejects.toThrow("Cuota agotada");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(outboundDao.create).not.toHaveBeenCalled();
  });

  it("rejects without calling Meta when the window is closed", async () => {
    const { outboundDao, templateStatusDao, mediaService, quotaService } =
      makeDaos();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const service = new WhatsappSendService(
      outboundDao,
      templateStatusDao,
      mediaService,
      quotaService,
    );
    const lastInboundAt = new Date(Date.now() - 25 * 60 * 60 * 1000);

    await expect(
      service.sendFreeText(channel, "5215500000000", "hola", lastInboundAt),
    ).rejects.toThrow(WhatsappWindowClosedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects without calling Meta when there is no prior inbound message", async () => {
    const { outboundDao, templateStatusDao, mediaService, quotaService } =
      makeDaos();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const service = new WhatsappSendService(
      outboundDao,
      templateStatusDao,
      mediaService,
      quotaService,
    );

    await expect(
      service.sendFreeText(channel, "5215500000000", "hola", null),
    ).rejects.toThrow(WhatsappWindowClosedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
