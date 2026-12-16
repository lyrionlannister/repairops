import { describe, expect, it, vi, afterEach } from "vitest";
import { WhatsappAutomationReplyService } from "../../../../src/messaging/whatsapp/services/whatsapp-automation-reply.service.js";
import type { WhatsappAccountDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-account.dao.js";
import type { WhatsappChannel } from "../../../../src/messaging/whatsapp/types/whatsapp-channel.types.js";
import type { WhatsappChannelService } from "../../../../src/messaging/whatsapp/services/whatsapp-channel.service.js";
import type { WhatsappSendService } from "../../../../src/messaging/whatsapp/services/whatsapp-send.service.js";
import type { ChatsService } from "../../../../src/messaging/chats/services/chats.service.js";
import type { ChatAutomationService } from "../../../../src/messaging/chats/services/chat-automation.service.js";
import type { WhatsappAccount } from "../../../../src/messaging/whatsapp/entities/whatsapp-account.entity.js";
import { mockEntity } from "../../../support/mock-entity.js";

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
const request = {
  accountId: "acc-1",
  from: "5215500000000",
  body: "hola\nmi celular",
  repairNoteId: "note-9",
  statusReplied: true,
};

function build(found: WhatsappAccount | null, automationResponse: { reply?: string } | null) {
  const whatsappAccountDao = {
    findById: vi.fn().mockResolvedValue(found),
  } as unknown as WhatsappAccountDao;
  const whatsappSendService = {
    sendFreeText: vi.fn().mockResolvedValue("wamid.out-1"),
    sendFreeTextOnce: vi.fn().mockResolvedValue("wamid.out-2"),
  } as unknown as WhatsappSendService;
  const chatsService = {
    recordMessage: vi.fn().mockResolvedValue(undefined),
  } as unknown as ChatsService;
  const chatAutomationService = {
    send: vi.fn().mockResolvedValue(automationResponse),
  } as unknown as ChatAutomationService;
  const whatsappChannelService = {
    forAccount: vi.fn().mockResolvedValue(channel),
  } as unknown as WhatsappChannelService;
  const service = new WhatsappAutomationReplyService(
    whatsappAccountDao,
    whatsappSendService,
    whatsappChannelService,
    chatsService,
    chatAutomationService,
  );
  return { service, whatsappAccountDao, whatsappSendService, chatsService, chatAutomationService };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("WhatsappAutomationReplyService.reply", () => {
  it("manda a n8n el tenant de la cuenta, envia el reply y lo guarda como ai", async () => {
    const { service, chatAutomationService, whatsappSendService, chatsService } = build(account, {
      reply: "Hola, ¿en qué te ayudo?",
    });

    await service.reply(request);

    expect(chatAutomationService.send).toHaveBeenCalledWith({
      tenantId: "tenant-1",
      from: "5215500000000",
      body: "hola\nmi celular",
      statusReplied: true,
    });
    expect(whatsappSendService.sendFreeText).toHaveBeenCalledWith(
      channel,
      "5215500000000",
      "Hola, ¿en qué te ayudo?",
      expect.any(Date),
    );
    expect(chatsService.recordMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: "outbound",
        sender: "ai",
        waMessageId: "wamid.out-1",
        repairNoteId: "note-9",
      }),
    );
  });

  it("con el wamid de origen envía con llave de idempotencia: un reintento no duplica la respuesta", async () => {
    const { service, whatsappSendService, chatsService } = build(account, { reply: "Listo" });

    await service.reply({ ...request, sourceMessageId: "wamid.in-7" });

    expect(whatsappSendService.sendFreeTextOnce).toHaveBeenCalledWith(
      "automation:wamid.in-7",
      channel,
      "5215500000000",
      "Listo",
      expect.any(Date),
    );
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
    expect(chatsService.recordMessage).toHaveBeenCalledWith(expect.objectContaining({ waMessageId: "wamid.out-2" }));
  });

  it("sin reply (mensaje absorbido por el buffer) no envia ni guarda nada", async () => {
    const { service, whatsappSendService, chatsService } = build(account, {});

    await service.reply(request);

    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
    expect(chatsService.recordMessage).not.toHaveBeenCalled();
  });

  it("una cuenta que no es del tenant en contexto (findById null) no llama a n8n ni envia", async () => {
    const { service, chatAutomationService, whatsappSendService } = build(null, { reply: "x" });

    await service.reply(request);

    expect(chatAutomationService.send).not.toHaveBeenCalled();
    expect(whatsappSendService.sendFreeText).not.toHaveBeenCalled();
  });
});
