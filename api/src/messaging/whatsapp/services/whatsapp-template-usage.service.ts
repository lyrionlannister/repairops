import { singleton } from "tsyringe";
import { WhatsappTemplateUsageDao } from "../daos/whatsapp-template-usage.dao.js";
import { WhatsappTenantTemplateDao } from "../daos/whatsapp-tenant-template.dao.js";
import { WhatsappPlatformTemplateDao } from "../daos/whatsapp-platform-template.dao.js";
import { WhatsappAccountDao } from "../daos/whatsapp-account.dao.js";
import { WhatsappPlatformAccountService } from "./whatsapp-platform-account.service.js";
import { WhatsappTemplateEditorService } from "./whatsapp-template-editor.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { TEMPLATE_TRIGGERS, findTemplateTrigger, type TemplateTrigger } from "../utils/template-triggers.js";
import type { WhatsappTemplateUsage } from "../entities/whatsapp-template-usage.entity.js";
import type { SetWhatsappTemplateUsageDto } from "../dtos/set-whatsapp-template-usage.dto.js";
import type { TemplateStore } from "../types/whatsapp-template-scope.types.js";
import type { WhatsappTemplateView } from "../types/whatsapp-template-view.types.js";

export class WhatsappTemplateUsageNotFoundError extends BusinessError {
  constructor(message: string) {
    super(message, 404);
  }
}

export interface TemplateUsageList {
  triggers: Array<TemplateTrigger & { usage: WhatsappTemplateUsage | null }>;
  candidates: WhatsappTemplateView[];
}

// Qué plantilla usa el taller para cada evento. Las candidatas salen del
// mismo ámbito que su canal: plantillas de plataforma o las propias.
@singleton()
export class WhatsappTemplateUsageService {
  constructor(
    private whatsappTemplateUsageDao: WhatsappTemplateUsageDao,
    private whatsappTenantTemplateDao: WhatsappTenantTemplateDao,
    private whatsappPlatformTemplateDao: WhatsappPlatformTemplateDao,
    private whatsappAccountDao: WhatsappAccountDao,
    private whatsappPlatformAccountService: WhatsappPlatformAccountService,
    private whatsappTemplateEditorService: WhatsappTemplateEditorService,
  ) {}

  private async scope(): Promise<{ store: TemplateStore; wabaId: string | null }> {
    const account = await this.whatsappAccountDao.getOrCreateForTenant();
    if (!account.ownedByPlatform) return { store: this.whatsappTenantTemplateDao, wabaId: account.wabaId };
    const platform = await this.whatsappPlatformAccountService.find();
    return { store: this.whatsappPlatformTemplateDao, wabaId: platform?.wabaId ?? null };
  }

  async list(): Promise<TemplateUsageList> {
    const { store, wabaId } = await this.scope();
    const usages = await this.whatsappTemplateUsageDao.findAllForTenant();
    return {
      triggers: TEMPLATE_TRIGGERS.map((trigger) => ({
        ...trigger,
        usage: usages.find((usage) => usage.triggerEvent === trigger.event) ?? null,
      })),
      candidates: await this.whatsappTemplateEditorService.list(store, wabaId),
    };
  }

  async set(event: string, dto: SetWhatsappTemplateUsageDto): Promise<WhatsappTemplateUsage> {
    if (!findTemplateTrigger(event)) throw new WhatsappTemplateUsageNotFoundError("Evento no encontrado");
    const { store } = await this.scope();
    const entry = await store.findById(dto.catalogEntryId);
    if (!entry) throw new WhatsappTemplateUsageNotFoundError("Plantilla no encontrada");
    return this.whatsappTemplateUsageDao.upsertForTrigger(event, entry.id, dto.enabled);
  }

  async remove(event: string): Promise<boolean> {
    return this.whatsappTemplateUsageDao.deleteByTrigger(event);
  }
}
