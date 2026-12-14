import { In, Repository } from "typeorm";
import { inject, singleton } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { WhatsappTemplateStatus } from "../entities/whatsapp-template-status.entity.js";

export type TemplateStatusData = Pick<WhatsappTemplateStatus, "status"> &
  Partial<Pick<WhatsappTemplateStatus, "metaTemplateId" | "rejectedReason" | "qualityScore" | "lastSyncedAt">>;

// Tabla global por WABA (ver la entidad). El wabaId siempre viene de las
// credenciales resueltas del canal o del evento firmado de Meta.
@singleton()
export class WhatsappTemplateStatusDao extends BaseDao<WhatsappTemplateStatus> {
  constructor(@inject(repositoryToken(WhatsappTemplateStatus)) repository: Repository<WhatsappTemplateStatus>) {
    super(repository);
  }

  async findForEntry(wabaId: string, catalogEntryId: string): Promise<WhatsappTemplateStatus | null> {
    return this.repository.findOneBy({ wabaId, catalogEntryId });
  }

  async findForEntries(wabaId: string, catalogEntryIds: string[]): Promise<WhatsappTemplateStatus[]> {
    if (catalogEntryIds.length === 0) return [];
    return this.repository.findBy({ wabaId, catalogEntryId: In(catalogEntryIds) });
  }

  async findByMetaTemplateId(wabaId: string, metaTemplateId: string): Promise<WhatsappTemplateStatus | null> {
    return this.repository.findOneBy({ wabaId, metaTemplateId });
  }

  async upsert(wabaId: string, catalogEntryId: string, data: TemplateStatusData): Promise<WhatsappTemplateStatus> {
    await this.repository.upsert({ wabaId, catalogEntryId, ...data }, ["wabaId", "catalogEntryId"]);
    return this.repository.findOneByOrFail({ wabaId, catalogEntryId });
  }

  async updateFields(id: string, data: Partial<TemplateStatusData>): Promise<void> {
    await this.repository.update({ id }, data);
  }
}
