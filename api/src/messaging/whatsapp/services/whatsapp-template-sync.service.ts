import { singleton } from "tsyringe";
import { WhatsappTemplateStatusDao } from "../daos/whatsapp-template-status.dao.js";
import { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";
import { WhatsappTemplateStatus } from "../entities/whatsapp-template-status.entity.js";
import { createTemplate, deleteTemplate, listTemplates, updateTemplate, type GraphTemplate } from "../clients/graph-templates.client.js";
import type { WhatsappCredentials } from "../types/whatsapp-credentials.types.js";
import type { WhatsappTemplateStatusValue } from "../types/whatsapp-template.types.js";

const STATUS_BY_META: Record<string, WhatsappTemplateStatusValue> = {
  PENDING: "PENDING",
  IN_APPEAL: "PENDING",
  PENDING_DELETION: "PENDING",
  APPROVED: "APPROVED",
  REINSTATED: "APPROVED",
  FLAGGED: "APPROVED",
  REJECTED: "REJECTED",
  PAUSED: "PAUSED",
  DISABLED: "DISABLED",
  DELETED: "DISABLED",
  ARCHIVED: "DISABLED",
  LOCKED: "DISABLED",
  LIMIT_EXCEEDED: "DISABLED",
};

export const toTemplateStatus = (metaStatus: string | undefined): WhatsappTemplateStatusValue | null =>
  (metaStatus && STATUS_BY_META[metaStatus]) || null;

export const rejectedReasonOf = (reason: string | undefined): string | null =>
  reason && reason !== "NONE" ? reason.slice(0, 100) : null;

// Habla con Meta por una plantilla en una WABA y guarda su estado. No sabe
// de talleres ni de permisos: eso lo decide quien la llama.
@singleton()
export class WhatsappTemplateSyncService {
  constructor(private whatsappTemplateStatusDao: WhatsappTemplateStatusDao) {}

  async statusesFor(wabaId: string | null, entries: WhatsappTemplateCatalogEntry[]): Promise<Map<string, WhatsappTemplateStatus>> {
    if (!wabaId) return new Map();
    const rows = await this.whatsappTemplateStatusDao.findForEntries(wabaId, entries.map((entry) => entry.id));
    return new Map(rows.map((row) => [row.catalogEntryId, row]));
  }

  async submit(credentials: WhatsappCredentials, entry: WhatsappTemplateCatalogEntry): Promise<WhatsappTemplateStatus> {
    const created = await createTemplate(credentials.wabaId, credentials.accessToken, entry);
    return this.whatsappTemplateStatusDao.upsert(credentials.wabaId, entry.id, {
      metaTemplateId: created.id,
      status: toTemplateStatus(created.status) ?? "PENDING",
      rejectedReason: null,
      lastSyncedAt: new Date(),
    });
  }

  async resubmit(credentials: WhatsappCredentials, entry: WhatsappTemplateCatalogEntry): Promise<WhatsappTemplateStatus> {
    const current = await this.whatsappTemplateStatusDao.findForEntry(credentials.wabaId, entry.id);
    if (!current?.metaTemplateId) return this.submit(credentials, entry);
    await updateTemplate(current.metaTemplateId, credentials.accessToken, entry);
    return this.whatsappTemplateStatusDao.upsert(credentials.wabaId, entry.id, {
      status: "PENDING",
      rejectedReason: null,
      lastSyncedAt: new Date(),
    });
  }

  async remove(credentials: WhatsappCredentials, entry: WhatsappTemplateCatalogEntry): Promise<void> {
    const current = await this.whatsappTemplateStatusDao.findForEntry(credentials.wabaId, entry.id);
    if (!current?.metaTemplateId) return;
    await deleteTemplate(credentials.wabaId, credentials.accessToken, entry.metaName, current.metaTemplateId);
  }

  // Para recuperar eventos perdidos del webhook: enlaza cada plantilla con la
  // que Meta tenga con su nombre e idioma, y da de alta las que falten.
  async resync(credentials: WhatsappCredentials, entries: WhatsappTemplateCatalogEntry[]): Promise<WhatsappTemplateStatus[]> {
    const remote = await listTemplates(credentials.wabaId, credentials.accessToken);
    const results: WhatsappTemplateStatus[] = [];
    for (const entry of entries) {
      const match = remote.find((template) => template.name === entry.metaName && template.language === entry.language);
      results.push(match ? await this.link(credentials.wabaId, entry, match) : await this.submit(credentials, entry));
    }
    return results;
  }

  private async link(wabaId: string, entry: WhatsappTemplateCatalogEntry, remote: GraphTemplate): Promise<WhatsappTemplateStatus> {
    return this.whatsappTemplateStatusDao.upsert(wabaId, entry.id, {
      metaTemplateId: remote.id,
      status: toTemplateStatus(remote.status) ?? "PENDING",
      rejectedReason: rejectedReasonOf(remote.rejected_reason),
      qualityScore: remote.quality_score?.score ?? null,
      lastSyncedAt: new Date(),
    });
  }
}
