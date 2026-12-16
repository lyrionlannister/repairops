import { singleton } from "tsyringe";
import { WhatsappTemplateUsageDao } from "../daos/whatsapp-template-usage.dao.js";
import { WhatsappTenantTemplateDao } from "../daos/whatsapp-tenant-template.dao.js";
import { WhatsappPlatformTemplateDao } from "../daos/whatsapp-platform-template.dao.js";
import { WhatsappChannelService } from "./whatsapp-channel.service.js";
import { WhatsappSendService } from "./whatsapp-send.service.js";
import type { WhatsappOutboundMessage } from "../entities/whatsapp-outbound-message.entity.js";
import type { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";

export interface FiredTemplate {
  message: WhatsappOutboundMessage;
  entry: WhatsappTemplateCatalogEntry | null;
}

// Envía la plantilla que el taller eligió para un evento. Sin uso configurado
// queda registrado como bloqueado; con el uso apagado no se envía nada.
@singleton()
export class WhatsappTemplateTriggerService {
  constructor(
    private whatsappTemplateUsageDao: WhatsappTemplateUsageDao,
    private whatsappTenantTemplateDao: WhatsappTenantTemplateDao,
    private whatsappPlatformTemplateDao: WhatsappPlatformTemplateDao,
    private whatsappChannelService: WhatsappChannelService,
    private whatsappSendService: WhatsappSendService,
  ) {}

  async fire(
    event: string,
    to: string,
    variables: Record<string, string>,
    idempotencyKey: string,
  ): Promise<FiredTemplate | null> {
    const usage = await this.whatsappTemplateUsageDao.findByTrigger(event);
    if (usage && !usage.enabled) return null;
    const channel = await this.whatsappChannelService.forCurrentTenant();
    const store = channel.account.ownedByPlatform ? this.whatsappPlatformTemplateDao : this.whatsappTenantTemplateDao;
    const entry = usage ? await store.findById(usage.catalogEntryId) : null;
    const message = await this.whatsappSendService.sendTemplate(channel, entry, entry?.key ?? event, to, variables, idempotencyKey);
    return { message, entry };
  }
}
