import { singleton } from "tsyringe";
import { WhatsappTemplateSyncService } from "./whatsapp-template-sync.service.js";
import { WhatsappTemplateMediaService, templateMediaPrefix, type PreparedTemplateHeader, type TemplateHeaderFile } from "./whatsapp-template-media.service.js";
import { WhatsappTemplateConflictError, WhatsappTemplateInvalidError } from "../errors/whatsapp-template.errors.js";
import { headerValueErrors, templateComponentErrors } from "../utils/template-components.js";
import type { CreateWhatsappTemplateDto } from "../dtos/create-whatsapp-template.dto.js";
import type { UpdateWhatsappTemplateDto } from "../dtos/update-whatsapp-template.dto.js";
import type { TemplateScope, TemplateStore } from "../types/whatsapp-template-scope.types.js";
import type { WhatsappTemplateView } from "../types/whatsapp-template-view.types.js";

// Alta, edición y baja de una plantilla en Meta y en la base, igual para la
// plataforma y para un taller con cuenta propia: el ámbito lo da el scope.
// Meta va primero: si rechaza, la base queda como estaba.
@singleton()
export class WhatsappTemplateEditorService {
  constructor(
    private whatsappTemplateSyncService: WhatsappTemplateSyncService,
    private whatsappTemplateMediaService: WhatsappTemplateMediaService,
  ) {}

  async list(store: TemplateStore, wabaId: string | null): Promise<WhatsappTemplateView[]> {
    const entries = await store.findAll();
    const statuses = await this.whatsappTemplateSyncService.statusesFor(wabaId, entries);
    return entries.map((entry) => ({ ...entry, sync: statuses.get(entry.id) ?? null }));
  }

  async create(scope: TemplateScope, dto: CreateWhatsappTemplateDto): Promise<WhatsappTemplateView> {
    await this.assertAvailable(scope.store, dto);
    const headerValue = dto.headerValue ?? null;
    this.assertValid(templateComponentErrors(dto.category, dto.components));
    this.assertValid(headerValueErrors(dto.components, headerValue, templateMediaPrefix(scope.mediaScope)));
    const entry = await scope.store.create({
      key: dto.key,
      metaName: dto.metaName,
      category: dto.category,
      language: dto.language,
      components: dto.components,
      headerValue,
    });
    try {
      return { ...entry, sync: await this.whatsappTemplateSyncService.submit(scope.credentials, entry) };
    } catch (error) {
      await scope.store.delete(entry.id);
      throw error;
    }
  }

  async update(scope: TemplateScope, id: string, dto: UpdateWhatsappTemplateDto): Promise<WhatsappTemplateView | null> {
    const entry = await scope.store.findById(id);
    if (!entry) return null;
    const headerValue = dto.headerValue === undefined ? entry.headerValue : dto.headerValue;
    this.assertValid(templateComponentErrors(entry.category, dto.components));
    this.assertValid(headerValueErrors(dto.components, headerValue, templateMediaPrefix(scope.mediaScope)));
    const sync = await this.whatsappTemplateSyncService.resubmit(scope.credentials, {
      ...entry,
      components: dto.components,
    });
    const saved = await scope.store.update(id, { components: dto.components, headerValue });
    return saved ? { ...saved, sync } : null;
  }

  async delete(scope: TemplateScope, id: string): Promise<boolean> {
    const entry = await scope.store.findById(id);
    if (!entry) return false;
    await this.whatsappTemplateSyncService.remove(scope.credentials, entry);
    return scope.store.delete(id);
  }

  async resync(scope: TemplateScope): Promise<WhatsappTemplateView[]> {
    await this.whatsappTemplateSyncService.resync(scope.credentials, await scope.store.findAll());
    return this.list(scope.store, scope.credentials.wabaId);
  }

  async uploadHeader(scope: TemplateScope, file: TemplateHeaderFile): Promise<PreparedTemplateHeader> {
    return this.whatsappTemplateMediaService.prepare(scope.mediaScope, scope.credentials, file);
  }

  private assertValid(errors: string[]): void {
    if (errors.length > 0) throw new WhatsappTemplateInvalidError(errors);
  }

  private async assertAvailable(store: TemplateStore, dto: CreateWhatsappTemplateDto): Promise<void> {
    if (await store.findByKeyAndLanguage(dto.key, dto.language)) {
      throw new WhatsappTemplateConflictError(`Ya existe una plantilla con la clave "${dto.key}" en ${dto.language}`);
    }
    if (await store.findByMetaNameAndLanguage(dto.metaName, dto.language)) {
      throw new WhatsappTemplateConflictError(`Ya existe una plantilla con el nombre "${dto.metaName}" en ${dto.language}`);
    }
  }
}
