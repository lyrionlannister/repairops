import { In, Not, IsNull, Repository } from "typeorm";
import { inject, singleton } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";

type TenantTemplateData = Omit<Partial<WhatsappTemplateCatalogEntry>, "tenantId">;

// No extiende TenantScopedDao porque la tabla también guarda las plantillas
// de plataforma (tenant_id NULL) y TenantOwned exige tenantId no nulo. Cada
// método filtra por el tenant del contexto, igual que TenantScopedDao.
@singleton()
export class WhatsappTenantTemplateDao extends BaseDao<WhatsappTemplateCatalogEntry> {
  constructor(
    @inject(repositoryToken(WhatsappTemplateCatalogEntry))
    repository: Repository<WhatsappTemplateCatalogEntry>,
  ) {
    super(repository);
  }

  async findAll(): Promise<WhatsappTemplateCatalogEntry[]> {
    return this.repository.find({
      where: { tenantId: getCurrentTenantId() },
      order: { key: "ASC", language: "ASC" },
    });
  }

  async findById(id: string): Promise<WhatsappTemplateCatalogEntry | null> {
    return this.repository.findOneBy({ id, tenantId: getCurrentTenantId() });
  }

  async findByKeyAndLanguage(key: string, language: string): Promise<WhatsappTemplateCatalogEntry | null> {
    return this.repository.findOneBy({ key, language, tenantId: getCurrentTenantId() });
  }

  async findByMetaNameAndLanguage(metaName: string, language: string): Promise<WhatsappTemplateCatalogEntry | null> {
    return this.repository.findOneBy({ metaName, language, tenantId: getCurrentTenantId() });
  }

  async findImportedFromIds(platformIds: string[]): Promise<string[]> {
    if (platformIds.length === 0) return [];
    const rows = await this.repository.find({
      select: { importedFromId: true },
      where: { tenantId: getCurrentTenantId(), importedFromId: In(platformIds) },
    });
    return rows.flatMap((row) => (row.importedFromId ? [row.importedFromId] : []));
  }

  async findAllImported(): Promise<WhatsappTemplateCatalogEntry[]> {
    return this.repository.findBy({ tenantId: getCurrentTenantId(), importedFromId: Not(IsNull()) });
  }

  // Lo usa solo el aviso firmado de Meta, que llega sin tenant en contexto.
  async updateCategoryAcrossTenants(id: string, category: WhatsappTemplateCatalogEntry["category"]): Promise<void> {
    await this.repository.update({ id }, { category });
  }

  async create(data: TenantTemplateData): Promise<WhatsappTemplateCatalogEntry> {
    return super.create({ ...data, tenantId: getCurrentTenantId() });
  }

  async update(id: string, data: TenantTemplateData): Promise<WhatsappTemplateCatalogEntry | null> {
    if (!(await this.findById(id))) return null;
    return super.update(id, data);
  }

  async delete(id: string): Promise<boolean> {
    if (!(await this.findById(id))) return false;
    return super.delete(id);
  }
}
