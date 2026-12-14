import { describe, expect, it, vi } from "vitest";
import { WhatsappTemplateEventService } from "../../../../src/messaging/whatsapp/services/whatsapp-template-event.service.js";
import { extractTemplateEvents } from "../../../../src/messaging/whatsapp/helpers/whatsapp-webhook.helpers.js";
import type { WhatsappTemplateStatusDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-template-status.dao.js";
import type { WhatsappTenantTemplateDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-tenant-template.dao.js";

const change = (field: string, value: Record<string, unknown>) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "waba-1", changes: [{ field, value }] }],
});

describe("extractTemplateEvents", () => {
  it("distingue estado, calidad y categoría", () => {
    expect(
      extractTemplateEvents(change("message_template_status_update", { event: "REJECTED", message_template_id: 77, reason: "INVALID_FORMAT" })),
    ).toEqual([{ kind: "status", wabaId: "waba-1", metaTemplateId: "77", event: "REJECTED", reason: "INVALID_FORMAT" }]);
    expect(
      extractTemplateEvents(change("message_template_status_update", { message_template_id: 77, new_quality_score: "RED", previous_quality_score: "GREEN" })),
    ).toEqual([{ kind: "quality", wabaId: "waba-1", metaTemplateId: "77", qualityScore: "RED" }]);
    expect(extractTemplateEvents(change("template_category_update", { message_template_id: "77", new_category: "MARKETING" }))).toEqual([
      { kind: "category", wabaId: "waba-1", metaTemplateId: "77", category: "MARKETING" },
    ]);
  });

  it("ignora mensajes y payloads sin id de plantilla", () => {
    expect(extractTemplateEvents(change("messages", { messages: [{ from: "1" }] }))).toEqual([]);
    expect(extractTemplateEvents(null)).toEqual([]);
  });
});

describe("WhatsappTemplateEventService", () => {
  const makeService = (found: { id: string; catalogEntryId: string } | null) => {
    const statusDao = {
      findByMetaTemplateId: vi.fn(async () => found),
      updateFields: vi.fn(async () => undefined),
    };
    const templateDao = { updateCategoryAcrossTenants: vi.fn(async () => undefined) };
    const service = new WhatsappTemplateEventService(
      statusDao as unknown as WhatsappTemplateStatusDao,
      templateDao as unknown as WhatsappTenantTemplateDao,
    );
    return { service, statusDao, templateDao };
  };

  it("guarda el rechazo con su motivo, buscando por WABA y id de Meta", async () => {
    const { service, statusDao } = makeService({ id: "9", catalogEntryId: "3" });
    await service.apply({ kind: "status", wabaId: "waba-1", metaTemplateId: "77", event: "REJECTED", reason: "INVALID_FORMAT" });
    expect(statusDao.findByMetaTemplateId).toHaveBeenCalledWith("waba-1", "77");
    expect(statusDao.updateFields).toHaveBeenCalledWith("9", expect.objectContaining({ status: "REJECTED", rejectedReason: "INVALID_FORMAT" }));
  });

  it("una aprobación limpia el motivo de rechazo", async () => {
    const { service, statusDao } = makeService({ id: "9", catalogEntryId: "3" });
    await service.apply({ kind: "status", wabaId: "waba-1", metaTemplateId: "77", event: "APPROVED", reason: "NONE" });
    expect(statusDao.updateFields).toHaveBeenCalledWith("9", expect.objectContaining({ status: "APPROVED", rejectedReason: null }));
  });

  it("actualiza la categoría de la plantilla", async () => {
    const { service, templateDao } = makeService({ id: "9", catalogEntryId: "3" });
    await service.apply({ kind: "category", wabaId: "waba-1", metaTemplateId: "77", category: "MARKETING" });
    expect(templateDao.updateCategoryAcrossTenants).toHaveBeenCalledWith("3", "MARKETING");
  });

  it("ignora plantillas desconocidas y estados no reconocidos", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const unknown = makeService(null);
    await unknown.service.apply({ kind: "quality", wabaId: "waba-1", metaTemplateId: "1", qualityScore: "RED" });
    expect(unknown.statusDao.updateFields).not.toHaveBeenCalled();

    const known = makeService({ id: "9", catalogEntryId: "3" });
    await known.service.apply({ kind: "status", wabaId: "waba-1", metaTemplateId: "77", event: "ALGO_NUEVO", reason: null });
    expect(known.statusDao.updateFields).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
