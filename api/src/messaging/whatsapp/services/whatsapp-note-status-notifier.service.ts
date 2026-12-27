import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { WhatsappTemplateTriggerService } from "./whatsapp-template-trigger.service.js";
import { ChatsService } from "../../chats/services/chats.service.js";
import { LocalService } from "../../../app_platform/local/services/local.service.js";
import { RepairNoteDeviceDao } from "../../../commerce/repair-notes/daos/repair-note-device.dao.js";
import { normalizePhone } from "../../chats/helpers/chats.helpers.js";
import { noteStatusEvent } from "../utils/template-triggers.js";
import { renderTemplateBody } from "../utils/template-message.js";
import type { RepairNote } from "../../../commerce/repair-notes/entities/repair-note.entity.js";

@singleton()
export class WhatsappNoteStatusNotifier {
  constructor(
    private whatsappTemplateTriggerService: WhatsappTemplateTriggerService,
    private chatsService: ChatsService,
    private localService: LocalService,
    private repairNoteDeviceDao: RepairNoteDeviceDao,
  ) {}

  // Llamar después de confirmar el estado en DB, fuera de la transacción: hace I/O hacia Meta.
  // Nunca lanza: la nota ya quedó guardada y un aviso fallido no debe hacer que el usuario la reintente.
  async notifyStatusChange(note: RepairNote, previousStatus: string | undefined): Promise<void> {
    if (previousStatus === note.status || !note.contactNumber) return;
    const event = noteStatusEvent(note.status);
    if (!event) return;

    try {
      const to = normalizePhone(note.contactNumber);
      const variables = await this.variablesFor(note);
      // La llave incluye la marca de actualización: un ida y vuelta al mismo estado vuelve a avisar,
      // y el mismo guardado (reintento) nunca avisa dos veces.
      const idempotencyKey = `note-status:${note.id}:${note.status}:${note.updatedAt.getTime()}`;
      const fired = await this.whatsappTemplateTriggerService.fire(event, to, variables, idempotencyKey);
      if (fired?.message.status !== "sent" || !fired.entry) return;

      await this.chatsService.recordMessage({
        contactPhone: to,
        direction: "outbound",
        sender: "ai",
        body: renderTemplateBody(fired.entry.components, variables),
        waMessageId: fired.message.metaMessageId,
        repairNoteId: note.id,
      });
    } catch (error) {
      logger.error("No se pudo enviar el aviso de estado de la nota por WhatsApp", error);
    }
  }

  private async variablesFor(note: RepairNote): Promise<Record<string, string>> {
    const [local, devices] = await Promise.all([
      this.localService.getConfig(),
      this.repairNoteDeviceDao.findByRepairNoteIds([note.id]),
    ]);
    return {
      nombre: note.customerName,
      nota: String(note.controlNumber),
      modelo: devices.map((device) => device.model).join(", "),
      taller: local.name ?? "",
    };
  }
}
