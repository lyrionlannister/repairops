import { singleton } from "tsyringe";
import { WhatsappPlatformTemplateDao } from "../daos/whatsapp-platform-template.dao.js";
import { WhatsappPlatformAccountService } from "./whatsapp-platform-account.service.js";
import { WhatsappTemplateEditorService } from "./whatsapp-template-editor.service.js";
import type { PreparedTemplateHeader, TemplateHeaderFile } from "./whatsapp-template-media.service.js";
import type { CreateWhatsappTemplateDto } from "../dtos/create-whatsapp-template.dto.js";
import type { UpdateWhatsappTemplateDto } from "../dtos/update-whatsapp-template.dto.js";
import type { TemplateScope } from "../types/whatsapp-template-scope.types.js";
import type { WhatsappTemplateView } from "../types/whatsapp-template-view.types.js";

export const PLATFORM_MEDIA_SCOPE = "platform";

// Plantillas de envío de la WABA de plataforma: las usan todos los talleres
// sin cuenta propia y solo el admin de plataforma las administra.
@singleton()
export class WhatsappPlatformTemplateService {
  constructor(
    private whatsappPlatformTemplateDao: WhatsappPlatformTemplateDao,
    private whatsappPlatformAccountService: WhatsappPlatformAccountService,
    private whatsappTemplateEditorService: WhatsappTemplateEditorService,
  ) {}

  private async scope(): Promise<TemplateScope> {
    return {
      store: this.whatsappPlatformTemplateDao,
      credentials: await this.whatsappPlatformAccountService.getCredentials(),
      mediaScope: PLATFORM_MEDIA_SCOPE,
    };
  }

  async list(): Promise<WhatsappTemplateView[]> {
    const account = await this.whatsappPlatformAccountService.find();
    return this.whatsappTemplateEditorService.list(this.whatsappPlatformTemplateDao, account?.wabaId ?? null);
  }

  async create(dto: CreateWhatsappTemplateDto): Promise<WhatsappTemplateView> {
    return this.whatsappTemplateEditorService.create(await this.scope(), dto);
  }

  async update(id: string, dto: UpdateWhatsappTemplateDto): Promise<WhatsappTemplateView | null> {
    return this.whatsappTemplateEditorService.update(await this.scope(), id, dto);
  }

  async delete(id: string): Promise<boolean> {
    return this.whatsappTemplateEditorService.delete(await this.scope(), id);
  }

  async resync(): Promise<WhatsappTemplateView[]> {
    return this.whatsappTemplateEditorService.resync(await this.scope());
  }

  async uploadHeader(file: TemplateHeaderFile): Promise<PreparedTemplateHeader> {
    return this.whatsappTemplateEditorService.uploadHeader(await this.scope(), file);
  }
}
