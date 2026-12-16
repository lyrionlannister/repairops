import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsappNoteStatusNotifier } from "../../../../src/messaging/whatsapp/services/whatsapp-note-status-notifier.service.js";
import type { WhatsappTemplateTriggerService } from "../../../../src/messaging/whatsapp/services/whatsapp-template-trigger.service.js";
import type { ChatsService } from "../../../../src/messaging/chats/services/chats.service.js";
import type { LocalService } from "../../../../src/app_platform/local/services/local.service.js";
import type { RepairNoteDeviceDao } from "../../../../src/commerce/repair-notes/daos/repair-note-device.dao.js";
import type { RepairNote } from "../../../../src/commerce/repair-notes/entities/repair-note.entity.js";
import type { WhatsappOutboundMessage } from "../../../../src/messaging/whatsapp/entities/whatsapp-outbound-message.entity.js";
import type { WhatsappTemplateCatalogEntry } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-catalog-entry.entity.js";
import { mockEntity } from "../../../support/mock-entity.js";

const updatedAt = new Date("2026-12-15T10:00:00Z");
const note = mockEntity<RepairNote>({
  id: "note-1",
  controlNumber: 1042,
  customerName: "Ana",
  contactNumber: "55 1234 5678",
  status: "done",
  updatedAt,
});
const entry = mockEntity<WhatsappTemplateCatalogEntry>({
  components: [{ type: "BODY", text: "Hola {{nombre}}, tu {{modelo}} (nota {{nota}}) está listo en {{taller}}." }],
});

function makeNotifier(status: WhatsappOutboundMessage["status"] = "sent") {
  const fire = vi.fn().mockResolvedValue({
    message: mockEntity<WhatsappOutboundMessage>({ status, metaMessageId: "wamid-1" }),
    entry,
  });
  const recordMessage = vi.fn().mockResolvedValue(undefined);
  const notifier = new WhatsappNoteStatusNotifier(
    { fire } as unknown as WhatsappTemplateTriggerService,
    { recordMessage } as unknown as ChatsService,
    { getConfig: vi.fn().mockResolvedValue({ name: "Celulares Pérez" }) } as unknown as LocalService,
    { findByRepairNoteIds: vi.fn().mockResolvedValue([{ model: "A52" }]) } as unknown as RepairNoteDeviceDao,
  );
  return { notifier, fire, recordMessage };
}

afterEach(() => vi.restoreAllMocks());

describe("WhatsappNoteStatusNotifier", () => {
  it("al cambiar de estado envía la plantilla del evento y la registra en el chat", async () => {
    const { notifier, fire, recordMessage } = makeNotifier();

    await notifier.notifyStatusChange(note, "in_repair");

    expect(fire).toHaveBeenCalledWith(
      "repair_note.status_changed_to_terminada",
      "5512345678",
      { nombre: "Ana", nota: "1042", modelo: "A52", taller: "Celulares Pérez" },
      `note-status:note-1:done:${updatedAt.getTime()}`,
    );
    expect(recordMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: "outbound",
        body: "Hola Ana, tu A52 (nota 1042) está listo en Celulares Pérez.",
        waMessageId: "wamid-1",
        repairNoteId: "note-1",
      }),
    );
  });

  it("no envía si el estado no cambió, si no hay teléfono o si el estado no tiene evento", async () => {
    const { notifier, fire } = makeNotifier();

    await notifier.notifyStatusChange(note, "done");
    await notifier.notifyStatusChange({ ...note, contactNumber: null } as RepairNote, "in_repair");
    await notifier.notifyStatusChange({ ...note, status: "delivered" }, "done");

    expect(fire).not.toHaveBeenCalled();
  });

  it("un envío bloqueado (sin plantilla aprobada) no se registra en el chat", async () => {
    const { notifier, recordMessage } = makeNotifier("blocked_not_approved");

    await notifier.notifyStatusChange(note, "in_repair");

    expect(recordMessage).not.toHaveBeenCalled();
  });

  it("nunca lanza: la nota ya quedó guardada aunque falle el aviso", async () => {
    const { notifier, fire } = makeNotifier();
    fire.mockRejectedValue(new Error("Cuota agotada"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(notifier.notifyStatusChange(note, "in_repair")).resolves.toBeUndefined();
  });
});
