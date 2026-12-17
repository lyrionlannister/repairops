import { singleton } from "tsyringe";
import { WhatsappTenantTemplateDao } from "../daos/whatsapp-tenant-template.dao.js";
import { WhatsappPlatformTemplateDao } from "../daos/whatsapp-platform-template.dao.js";
import { WhatsappAccountDao } from "../daos/whatsapp-account.dao.js";
import { WhatsappChannelService } from "./whatsapp-channel.service.js";
import { WhatsappPlatformAccountService } from "./whatsapp-platform-account.service.js";
import { WhatsappTemplateEditorService } from "./whatsapp-template-editor.service.js";
import { WhatsappTemplateSyncService } from "./whatsapp-template-sync.service.js";
import { WhatsappTemplateMediaService, type PreparedTemplateHeader, type TemplateHeaderFile } from "./whatsapp-template-media.service.js";
import { WhatsappTemplateReadOnlyError } from "../errors/whatsapp-template.errors.js";
import { WhatsappGraphApiError } from "../clients/graph-http.js";
import { BusinessError } from "../../../core/http/business-error.js";
import type { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";
import type { CreateWhatsappTemplateDto } from "../dtos/create-whatsapp-template.dto.js";
import type { UpdateWhatsappTemplateDto } from "../dtos/update-whatsapp-template.dto.js";
import type { TemplateScope } from "../types/whatsapp-template-scope.types.js";
import type { TemplateComponent } from "../types/whatsapp-template.types.js";
import type { TenantTemplateList, WhatsappTemplateView } from "../types/whatsapp-template-view.types.js";

export interface TemplateImportFailure {
  key: string;
  language: string;
  error: string;
}

export interface TemplateImportResult {
  imported: WhatsappTemplateView[];
  failed: TemplateImportFailure[];
}

const withSampleHandle = (components: TemplateComponent[], handle: string | null): TemplateComponent[] =>
  components.map((component) =>
    component.type === "HEADER" && handle
      ? { ...component, example: { ...component.example, header_handle: [handle] } }
      : component,
  );

const importErrorMessage = (error: unknown): string =>
  error instanceof WhatsappGraphApiError || error instanceof BusinessError
    ? error.message
    : "No se pudo dar de alta en Meta. Usa resincronizar para reintentar.";

// Plantillas de envío de un taller con cuenta propia, en su propia WABA. Un
// taller en la cuenta de plataforma solo ve las de plataforma (sin editar).
@singleton()
export class WhatsappTenantTemplateService {
  constructor(
    private whatsappTenantTemplateDao: WhatsappTenantTemplateDao,
    private whatsappPlatformTemplateDao: WhatsappPlatformTemplateDao,
    private whatsappAccountDao: WhatsappAccountDao,
    private whatsappChannelService: WhatsappChannelService,
    private whatsappPlatformAccountService: WhatsappPlatformAccountService,
    private whatsappTemplateEditorService: WhatsappTemplateEditorService,
    private whatsappTemplateSyncService: WhatsappTemplateSyncService,
    private whatsappTemplateMediaService: WhatsappTemplateMediaService,
  ) {}

  private async ownScope(): Promise<TemplateScope> {
    const { account, credentials } = await this.whatsappChannelService.forCurrentTenant();
    if (account.ownedByPlatform) throw new WhatsappTemplateReadOnlyError();
    return { store: this.whatsappTenantTemplateDao, credentials, mediaScope: `account-${account.publicId}` };
  }

  async list(): Promise<TenantTemplateList> {
    const account = await this.whatsappAccountDao.getOrCreateForTenant();
    if (!account.ownedByPlatform) {
      return {
        editable: true,
        templates: await this.whatsappTemplateEditorService.list(this.whatsappTenantTemplateDao, account.wabaId),
      };
    }
    const platform = await this.whatsappPlatformAccountService.find();
    return {
      editable: false,
      templates: await this.whatsappTemplateEditorService.list(this.whatsappPlatformTemplateDao, platform?.wabaId ?? null),
    };
  }

  async create(dto: CreateWhatsappTemplateDto): Promise<WhatsappTemplateView> {
    return this.whatsappTemplateEditorService.create(await this.ownScope(), dto);
  }

  async update(id: string, dto: UpdateWhatsappTemplateDto): Promise<WhatsappTemplateView | null> {
    return this.whatsappTemplateEditorService.update(await this.ownScope(), id, dto);
  }

  async delete(id: string): Promise<boolean> {
    return this.whatsappTemplateEditorService.delete(await this.ownScope(), id);
  }

  async resync(): Promise<WhatsappTemplateView[]> {
    return this.whatsappTemplateEditorService.resync(await this.ownScope());
  }

  async uploadHeader(file: TemplateHeaderFile): Promise<PreparedTemplateHeader> {
    return this.whatsappTemplateEditorService.uploadHeader(await this.ownScope(), file);
  }

  async listImportable(): Promise<WhatsappTemplateView[]> {
    await this.ownScope();
    const platform = await this.whatsappPlatformAccountService.find();
    const templates = await this.whatsappTemplateEditorService.list(this.whatsappPlatformTemplateDao, platform?.wabaId ?? null);
    const imported = new Set(await this.whatsappTenantTemplateDao.findImportedFromIds(templates.map((t) => t.id)));
    return templates.filter((template) => !imported.has(template.id));
  }

  // Cada plantilla elegida se copia al taller y se da de alta en su WABA. Si
  // Meta rechaza una, la copia queda (para corregirla o resincronizar) y se
  // informa sin frenar las demás.
  async import(platformIds: string[]): Promise<TemplateImportResult> {
    const scope = await this.ownScope();
    const sources = await this.whatsappPlatformTemplateDao.findByIds(platformIds);
    const alreadyImported = new Set(await this.whatsappTenantTemplateDao.findImportedFromIds(sources.map((s) => s.id)));
    const result: TemplateImportResult = { imported: [], failed: [] };

    for (const source of sources) {
      if (alreadyImported.has(source.id)) continue;
      const failure = (error: string) => result.failed.push({ key: source.key, language: source.language, error });
      if (
        (await this.whatsappTenantTemplateDao.findByKeyAndLanguage(source.key, source.language)) ||
        (await this.whatsappTenantTemplateDao.findByMetaNameAndLanguage(source.metaName, source.language))
      ) {
        failure("Ya tienes una plantilla con esa clave o nombre en ese idioma");
        continue;
      }
      let copy: WhatsappTemplateCatalogEntry | null = null;
      try {
        copy = await this.copyToTenant(scope, source);
        const sync = await this.whatsappTemplateSyncService.submit(scope.credentials, copy);
        result.imported.push({ ...copy, sync });
      } catch (error) {
        if (copy) result.imported.push({ ...copy, sync: null });
        failure(importErrorMessage(error));
      }
    }
    return result;
  }

  private async copyToTenant(scope: TemplateScope, source: WhatsappTemplateCatalogEntry): Promise<WhatsappTemplateCatalogEntry> {
    const headerValue = await this.whatsappTemplateMediaService.copy(source.headerValue, scope.mediaScope);
    const handle = await this.whatsappTemplateMediaService.sampleHandle(headerValue, scope.credentials);
    return this.whatsappTenantTemplateDao.create({
      key: source.key,
      metaName: source.metaName,
      category: source.category,
      language: source.language,
      components: withSampleHandle(source.components, handle),
      headerValue,
      importedFromId: source.id,
    });
  }
}
