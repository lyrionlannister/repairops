import { describe, expect, it, vi } from "vitest";
import {
  WhatsappTemplateUsageNotFoundError,
  WhatsappTemplateUsageService,
} from "../../../../src/messaging/whatsapp/services/whatsapp-template-usage.service.js";

const EVENT = "repair_note.status_changed_to_terminada";

function makeService(ownedByPlatform: boolean) {
  const usageDao = {
    findAllForTenant: vi.fn(async () => [{ triggerEvent: EVENT, catalogEntryId: "7", enabled: true }]),
    upsertForTrigger: vi.fn(async (event: string, id: string, enabled: boolean) => ({ triggerEvent: event, catalogEntryId: id, enabled })),
  };
  const tenantDao = { findById: vi.fn(async (id: string) => (id === "propia" ? { id } : null)), findAll: vi.fn() };
  const platformDao = { findById: vi.fn(async (id: string) => (id === "plataforma" ? { id } : null)), findAll: vi.fn() };
  const editor = { list: vi.fn(async () => []) };
  const service = new WhatsappTemplateUsageService(
    usageDao as never,
    tenantDao as never,
    platformDao as never,
    { getOrCreateForTenant: vi.fn(async () => ({ ownedByPlatform, wabaId: "waba-own" })) } as never,
    { find: vi.fn(async () => ({ wabaId: "waba-plat" })) } as never,
    editor as never,
  );
  return { service, usageDao, tenantDao, platformDao, editor };
}

describe("WhatsappTemplateUsageService", () => {
  it("lista los eventos con su uso y las candidatas del ámbito del canal", async () => {
    const { service, editor, platformDao } = makeService(true);
    const list = await service.list();
    expect(list.triggers.find((trigger) => trigger.event === EVENT)).toEqual(expect.objectContaining({ event: EVENT, usage: expect.objectContaining({ catalogEntryId: "7" }) }));
    expect(editor.list).toHaveBeenCalledWith(platformDao, "waba-plat");
  });

  it("un taller en la cuenta de plataforma solo usa plantillas de plataforma", async () => {
    const { service, usageDao } = makeService(true);
    await expect(service.set(EVENT, { catalogEntryId: "propia", enabled: true })).rejects.toBeInstanceOf(WhatsappTemplateUsageNotFoundError);
    await service.set(EVENT, { catalogEntryId: "plataforma", enabled: false });
    expect(usageDao.upsertForTrigger).toHaveBeenCalledWith(EVENT, "plataforma", false);
  });

  it("un taller con cuenta propia solo usa las suyas", async () => {
    const { service } = makeService(false);
    await expect(service.set(EVENT, { catalogEntryId: "plataforma", enabled: true })).rejects.toThrow("Plantilla no encontrada");
    await expect(service.set(EVENT, { catalogEntryId: "propia", enabled: true })).resolves.toEqual(
      expect.objectContaining({ catalogEntryId: "propia" }),
    );
  });

  it("rechaza un evento que no existe", async () => {
    const { service } = makeService(false);
    await expect(service.set("otro.evento", { catalogEntryId: "propia", enabled: true })).rejects.toThrow("Evento no encontrado");
  });
});
