import { describe, expect, it, vi, afterEach } from "vitest";
import { WhatsappInboundService } from "../../../../src/messaging/whatsapp/services/whatsapp-inbound.service.js";
import { InboundMessageRecorder } from "../../../../src/messaging/whatsapp/services/inbound-message-recorder.service.js";
import { WhatsappNoteStatusReplyService } from "../../../../src/messaging/whatsapp/services/whatsapp-note-status-reply.service.js";
import type { WhatsappSettingsService } from "../../../../src/messaging/whatsapp/services/whatsapp-settings.service.js";
import type { WhatsappTenantResolver } from "../../../../src/messaging/whatsapp/services/whatsapp-tenant-resolver.service.js";
import type { WhatsappSendService } from "../../../../src/messaging/whatsapp/services/whatsapp-send.service.js";
import type { ChatsService } from "../../../../src/messaging/chats/services/chats.service.js";
import type { ChatMediaService } from "../../../../src/messaging/chats/services/chat-media.service.js";
import type { WhatsappAutomationQueueService } from "../../../../src/messaging/whatsapp/services/whatsapp-automation-queue.service.js";
import type { WhatsappNotificationQueueService } from "../../../../src/messaging/whatsapp/services/whatsapp-notification-queue.service.js";
import type { LocalService } from "../../../../src/app_platform/local/services/local.service.js";
import type { WhatsappAccount } from "../../../../src/messaging/whatsapp/entities/whatsapp-account.entity.js";
import type { RepairNote } from "../../../../src/commerce/repair-notes/entities/repair-note.entity.js";
import type { WhatsappChannel } from "../../../../src/messaging/whatsapp/types/whatsapp-channel.types.js";
import { mockEntity } from "../../../support/mock-entity.js";
import { humanModeService } from "../../../../src/app_platform/human-mode/human-mode.service.js";

vi.mock("../../../../src/app_platform/human-mode/human-mode.service.js", () => ({
  humanModeService: { isActive: vi.fn(), activate: vi.fn(), deactivate: vi.fn() },
}));

const account = mockEntity<WhatsappAccount>({
  id: "acc-1",
  tenantId: "tenant-1",
  phoneNumberId: "phone-1",
  accessToken: "token-1",
});
const channel = {
  account,
  credentials: { wabaId: "waba-1", phoneNumberId: "phone-1", accessToken: "token-1", appId: null },
} as WhatsappChannel;
const note = mockEntity<RepairNote>({
  id: "note-9",
  tenantId: "tenant-1",
  controlNumber: 1042,
  status: "done",
  publicRef: "7F3K2A9B",
});

function makeDeps(
  resolved: { channel: WhatsappChannel; note: RepairNote | null } | null = { channel, note },
) {
  const tenantResolver = {
    resolve: vi.fn().mockResolvedValue(resolved),
  } as unknown as WhatsappTenantResolver;
  const sendFreeText = vi.fn().mockResolvedValue("wamid.out-1");
  const whatsappSendService = {
    sendFreeText,
    sendFreeTextOnce: vi.fn((_key: string, ...args: unknown[]) => sendFreeText(...args)),
  } as unknown as WhatsappSendService;
  const chatsService = {
    recordMessage: vi.fn().mockResolvedValue(undefined),
    saveContactName: vi.fn().mockResolvedValue(undefined),
  } as unknown as ChatsService;
  const localService = {
    getConfig: vi.fn().mockResolvedValue({ name: "Celulares Pérez" }),
  } as unknown as LocalService;
  const chatMediaService = {
    ingest: vi.fn().mockResolvedValue({
      mediaKey: "tenants/tenant-1/chat/5215500000000/wamid.in-1.jpg",
      mediaMime: "image/jpeg",
      mediaSize: 10,
    }),
  } as unknown as ChatMediaService;
  const settingsService = {
    isPhoneExcluded: vi.fn().mockResolvedValue(false),
    aiRepliesEnabled: vi.fn().mockResolvedValue(true),
  } as unknown as WhatsappSettingsService;
  const automationQueue = {
    enqueue: vi.fn().mockResolvedValue(undefined),
  } as unknown as WhatsappAutomationQueueService;
  const notificationQueue = {
    flushPending: vi.fn().mockResolvedValue(undefined),
  } as unknown as WhatsappNotificationQueueService;

  const service = new WhatsappInboundService(
    tenantResolver,
    settingsService,
    new InboundMessageRecorder(chatsService, chatMediaService),
    notificationQueue,
    automationQueue,
    new WhatsappNoteStatusReplyService(whatsappSendService, chatsService, localService),
  );
  return {
    service,
    chatMediaService,
    whatsappSendService,
    chatsService,
    settingsService,
    automationQueue,
    notificationQueue,
  };
}

const incoming = {
  phoneNumberId: "phone-1",
  from: "5215500000000",
  messageId: "wamid.in-1",
  body: "Hola (ref: 7F3K2A9B)",
  messageType: "text" as const,
};
const READY_REPLY =
  "Nota #1042 de Celulares Pérez:\n¡Tu equipo ya está listo! Ya puedes pasar por él.";

afterEach(() => {
  vi.clearAllMocks();
});

describe("WhatsappInboundService.handleIncomingMessage", () => {
  it("no hace nada si el mensaje no se puede atribuir a un tenant", async () => {
    const { service, chatsService, whatsappSendService } = makeDeps(null);

    await service.handle(incoming);

    expect(chatsService.recordMessage).not.toHaveBeenCalled();
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
  });

  it("con ref valido guarda el entrante, responde el estado y guarda la respuesta", async () => {
    const { service, chatsService, whatsappSendService, notificationQueue } = makeDeps();
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle({ ...incoming, contactName: "Ana" });

    expect(notificationQueue.flushPending).toHaveBeenCalledWith(
      "note-9",
      "5215500000000",
      channel,
    );
    expect(chatsService.recordMessage).toHaveBeenNthCalledWith(1, {
      contactPhone: "5215500000000",
      direction: "inbound",
      sender: "customer",
      body: "Hola (ref: 7F3K2A9B)",
      waMessageId: "wamid.in-1",
      repairNoteId: "note-9",
      messageType: "text",
      mediaKey: null,
      mediaMime: null,
      mediaSize: null,
      locationLat: null,
      locationLng: null,
    });
    expect(whatsappSendService.sendFreeText).toHaveBeenCalledWith(
      channel,
      "5215500000000",
      READY_REPLY,
      expect.any(Date),
    );
    expect(chatsService.recordMessage).toHaveBeenNthCalledWith(2, {
      contactPhone: "5215500000000",
      direction: "outbound",
      sender: "ai",
      body: READY_REPLY,
      waMessageId: "wamid.out-1",
      repairNoteId: "note-9",
    });
  });

  it("la respuesta nunca incluye datos del cliente ni saldo", async () => {
    const { service, whatsappSendService } = makeDeps();
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle({ ...incoming, contactName: "Ana" });

    const sent = vi.mocked(whatsappSendService.sendFreeText).mock.calls[0][2];
    expect(sent).not.toMatch(/Ana|\$|saldo/i);
  });

  it("sin nota (sin ref o ref inexistente) guarda el mensaje, no responde y no intenta destrabar pendientes", async () => {
    const { service, chatsService, whatsappSendService, notificationQueue } = makeDeps({
      channel,
      note: null,
    });
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle({ ...incoming, body: "hola" });

    expect(chatsService.recordMessage).toHaveBeenCalledTimes(1);
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
    expect(notificationQueue.flushPending).not.toHaveBeenCalled();
  });

  it("un estado desconocido no genera respuesta", async () => {
    const { service, whatsappSendService } = makeDeps({
      channel,
      note: { ...note, status: "raro" },
    });
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle(incoming);

    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
  });

  it("un teléfono excluido no se guarda ni recibe respuesta", async () => {
    const { service, settingsService, chatsService, whatsappSendService } = makeDeps();
    vi.mocked(settingsService.isPhoneExcluded).mockResolvedValue(true);

    await service.handle(incoming);

    expect(chatsService.recordMessage).not.toHaveBeenCalled();
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
  });

  it("con las respuestas automáticas apagadas guarda el mensaje y no responde", async () => {
    const { service, settingsService, chatsService, whatsappSendService } = makeDeps();
    vi.mocked(settingsService.aiRepliesEnabled).mockResolvedValue(false);

    await service.handle(incoming);

    expect(chatsService.recordMessage).toHaveBeenCalledTimes(1);
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
  });

  it("en modo humano guarda el mensaje (la ventana de 24h sigue abierta) y no responde", async () => {
    const { service, chatsService, whatsappSendService } = makeDeps();
    vi.mocked(humanModeService.isActive).mockResolvedValue(true);

    await service.handle(incoming);

    expect(chatsService.recordMessage).toHaveBeenCalledWith(
      expect.objectContaining({ direction: "inbound" }),
    );
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
  });
});

describe("WhatsappInboundService respuesta de estado idempotente", () => {
  it("envia la respuesta de estado con una clave derivada del wamid entrante", async () => {
    const { service, whatsappSendService } = makeDeps();
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle(incoming);

    expect(whatsappSendService.sendFreeTextOnce).toHaveBeenCalledWith(
      "status:wamid.in-1",
      channel,
      "5215500000000",
      READY_REPLY,
      expect.any(Date),
    );
  });
});

describe("WhatsappInboundService reenvio a n8n", () => {
  it("encola el texto con el tenant y la cuenta resueltos por el API, sin el token", async () => {
    const { service, automationQueue } = makeDeps({ channel, note: null });
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle({ ...incoming, body: "hola" });

    expect(automationQueue.enqueue).toHaveBeenCalledWith({
      tenantId: "tenant-1",
      accountId: "acc-1",
      from: "5215500000000",
      body: "hola",
      repairNoteId: null,
      sourceMessageId: "wamid.in-1",
    });
  });

  it("con ref valido encola con la nota y ademas responde el estado", async () => {
    const { service, automationQueue, whatsappSendService } = makeDeps();
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle(incoming);

    expect(automationQueue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ repairNoteId: "note-9" }),
    );
    expect(whatsappSendService.sendFreeText).toHaveBeenCalledTimes(1);
  });

  it("no encola en modo humano, con respuestas apagadas ni sin texto", async () => {
    const human = makeDeps({ channel, note: null });
    vi.mocked(humanModeService.isActive).mockResolvedValue(true);
    await human.service.handle({ ...incoming, body: "hola" });

    vi.mocked(humanModeService.isActive).mockResolvedValue(false);
    const off = makeDeps({ channel, note: null });
    vi.mocked(off.settingsService.aiRepliesEnabled).mockResolvedValue(false);
    await off.service.handle({ ...incoming, body: "hola" });

    const empty = makeDeps({ channel, note: null });
    await empty.service.handle({ ...incoming, body: "  " });

    expect(human.automationQueue.enqueue).not.toHaveBeenCalled();
    expect(off.automationQueue.enqueue).not.toHaveBeenCalled();
    expect(empty.automationQueue.enqueue).not.toHaveBeenCalled();
  });
});

describe("WhatsappInboundService mensajes que no son texto", () => {
  it("guarda una foto descargada con su clave de archivo y no responde", async () => {
    const { service, chatMediaService, chatsService, whatsappSendService } = makeDeps({
      channel,
      note: null,
    });
    vi.mocked(humanModeService.isActive).mockResolvedValue(false);

    await service.handle({
      phoneNumberId: "phone-1",
      from: "5215500000000",
      messageId: "wamid.in-1",
      body: "mi pantalla",
      messageType: "image",
      media: { id: "media-1", mimeType: "image/jpeg" },
    });

    expect(chatMediaService.ingest).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaId: "media-1",
        waMessageId: "wamid.in-1",
        contactPhone: "5215500000000",
        accessToken: "token-1",
      }),
    );
    expect(chatsService.recordMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        messageType: "image",
        body: "mi pantalla",
        mediaKey: "tenants/tenant-1/chat/5215500000000/wamid.in-1.jpg",
        mediaMime: "image/jpeg",
        mediaSize: 10,
      }),
    );
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
  });

  it("si el archivo no se pudo guardar, registra el mensaje con su tipo y sin archivo", async () => {
    const { service, chatMediaService, chatsService } = makeDeps({ channel, note: null });
    vi.mocked(chatMediaService.ingest).mockResolvedValue(null);

    await service.handle({
      phoneNumberId: "phone-1",
      from: "5215500000000",
      messageId: "wamid.in-2",
      body: "",
      messageType: "audio",
      media: { id: "media-2" },
    });

    expect(chatsService.recordMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        messageType: "audio",
        mediaKey: null,
        mediaMime: null,
        mediaSize: null,
      }),
    );
  });

  it("guarda una ubicacion con latitud y longitud, sin descargar nada", async () => {
    const { service, chatMediaService, chatsService } = makeDeps({ channel, note: null });

    await service.handle({
      phoneNumberId: "phone-1",
      from: "5215500000000",
      messageId: "wamid.in-3",
      body: "",
      messageType: "location",
      location: { lat: "19.432600", lng: "-99.133200" },
    });

    expect(chatMediaService.ingest).not.toHaveBeenCalled();
    expect(chatsService.recordMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        messageType: "location",
        locationLat: "19.432600",
        locationLng: "-99.133200",
        mediaKey: null,
      }),
    );
  });

  it("un teléfono excluido no descarga ni guarda archivos", async () => {
    const { service, settingsService, chatMediaService, chatsService } = makeDeps({
      channel,
      note: null,
    });
    vi.mocked(settingsService.isPhoneExcluded).mockResolvedValue(true);

    await service.handle({
      phoneNumberId: "phone-1",
      from: "5215500000000",
      messageId: "wamid.in-4",
      body: "",
      messageType: "image",
      media: { id: "media-4" },
    });

    expect(chatMediaService.ingest).not.toHaveBeenCalled();
    expect(chatsService.recordMessage).not.toHaveBeenCalled();
  });
});
