import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { WhatsappTemplateStatusDao } from "../daos/whatsapp-template-status.dao.js";
import { WhatsappTenantTemplateDao } from "../daos/whatsapp-tenant-template.dao.js";
import { rejectedReasonOf, toTemplateStatus } from "./whatsapp-template-sync.service.js";
import type { WhatsappTemplateEvent } from "../helpers/whatsapp-webhook.helpers.js";
import type { WhatsappTemplateCategory } from "../types/whatsapp-template.types.js";

const CATEGORIES: readonly string[] = ["UTILITY", "MARKETING", "AUTHENTICATION"] satisfies WhatsappTemplateCategory[];

// Aplica los avisos de Meta sobre plantillas (aprobación, calidad,
// categoría). La fila se busca por WABA + id de Meta: el WABA viene del
// evento ya firmado. Un aviso de una plantilla que no conocemos se ignora.
@singleton()
export class WhatsappTemplateEventService {
  constructor(
    private whatsappTemplateStatusDao: WhatsappTemplateStatusDao,
    private whatsappTenantTemplateDao: WhatsappTenantTemplateDao,
  ) {}

  async apply(event: WhatsappTemplateEvent): Promise<void> {
    const status = await this.whatsappTemplateStatusDao.findByMetaTemplateId(event.wabaId, event.metaTemplateId);
    if (!status) {
      logger.warn("Aviso de plantilla de WhatsApp desconocida", { wabaId: event.wabaId, metaTemplateId: event.metaTemplateId });
      return;
    }
    if (event.kind === "quality") {
      await this.whatsappTemplateStatusDao.updateFields(status.id, { qualityScore: event.qualityScore.slice(0, 20) });
      return;
    }
    if (event.kind === "category") {
      if (CATEGORIES.includes(event.category)) {
        await this.whatsappTenantTemplateDao.updateCategoryAcrossTenants(
          status.catalogEntryId,
          event.category as WhatsappTemplateCategory,
        );
      }
      return;
    }
    const next = toTemplateStatus(event.event);
    if (!next) {
      logger.warn("Estado de plantilla de WhatsApp no reconocido", { event: event.event });
      return;
    }
    await this.whatsappTemplateStatusDao.updateFields(status.id, {
      status: next,
      rejectedReason: next === "REJECTED" ? rejectedReasonOf(event.reason ?? undefined) : null,
      lastSyncedAt: new Date(),
    });
  }
}
