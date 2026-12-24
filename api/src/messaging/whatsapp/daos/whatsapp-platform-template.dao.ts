import { In, IsNull, Repository } from "typeorm";
import { inject, singleton } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";

type PlatformTemplateData = Omit<Partial<WhatsappTemplateCatalogEntry>, "tenantId" | "importedFromId">;

// Plantillas de plataforma (tenant_id NULL). Solo las alcanzan rutas con
// permiso de plataforma o lecturas que ya resolvieron que el taller usa la
// cuenta de plataforma.
@singleton()
export class WhatsappPlatformTemplateDao extends BaseDao<WhatsappTemplateCatalogEntry> {
  constructor(
    @inject(repositoryToken(WhatsappTemplateCatalogEntry))
    repository: Repository<WhatsappTemplateCatalogEntry>,
  ) {
    super(repository);
  }

  async findAll(): Promise<WhatsappTemplateCatalogEntry[]> {
    return this.repository.find({ where: { tenantId: IsNull() }, order: { key: "ASC", language: "ASC" } });
  }

  async findById(id: string): Promise<WhatsappTemplateCatalogEntry | null> {
    return this.repository.findOneBy({ id, tenantId: IsNull() });
  }

  async findByIds(ids: string[]): Promise<WhatsappTemplateCatalogEntry[]> {
    if (ids.length === 0) return [];
    return this.repository.findBy({ id: In(ids), tenantId: IsNull() });
  }

  async findByKeyAndLanguage(key: string, language: string): Promise<WhatsappTemplateCatalogEntry | null> {
    return this.repository.findOneBy({ key, language, tenantId: IsNull() });
  }

  async findByMetaNameAndLanguage(metaName: string, language: string): Promise<WhatsappTemplateCatalogEntry | null> {
    return this.repository.findOneBy({ metaName, language, tenantId: IsNull() });
  }

  async create(data: PlatformTemplateData): Promise<WhatsappTemplateCatalogEntry> {
    return super.create({ ...data, tenantId: null, importedFromId: null });
  }

  async update(id: string, data: PlatformTemplateData): Promise<WhatsappTemplateCatalogEntry | null> {
    if (!(await this.findById(id))) return null;
    return super.update(id, data);
  }

  async delete(id: string): Promise<boolean> {
    if (!(await this.findById(id))) return false;
    return super.delete(id);
  }
}
