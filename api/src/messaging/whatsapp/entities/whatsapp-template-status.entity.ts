import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, Unique, UpdateDateColumn } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { WhatsappTemplateCatalogEntry } from "./whatsapp-template-catalog-entry.entity.js";
import type { WhatsappTemplateStatusValue } from "../types/whatsapp-template.types.js";

export type { WhatsappTemplateStatusValue } from "../types/whatsapp-template.types.js";

// Sin tenant_id a propósito: Meta aprueba la plantilla por WABA, y la WABA de
// plataforma la comparten todos los talleres sin cuenta propia. El WABA
// siempre sale de las credenciales ya resueltas del canal, nunca del cliente.
@Entity("whatsapp_template_statuses")
@Unique("UQ_whatsapp_template_statuses_waba_entry", ["wabaId", "catalogEntryId"])
@Index("IDX_whatsapp_template_statuses_meta_template_id", ["metaTemplateId"])
@Index("IDX_whatsapp_template_statuses_catalog_entry_id", ["catalogEntryId"])
@Check("CHK_whatsapp_template_statuses_status", `"status" IN ('PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED')`)
export class WhatsappTemplateStatus extends BaseEntity {
  @Column({ type: "varchar", length: 50, nullable: false, name: "waba_id" })
  wabaId!: string;

  @Column({ type: "bigint", nullable: false, name: "catalog_entry_id" })
  catalogEntryId!: string;

  @ManyToOne(() => WhatsappTemplateCatalogEntry, { onDelete: "CASCADE" })
  @JoinColumn({ name: "catalog_entry_id" })
  catalogEntry?: WhatsappTemplateCatalogEntry;

  @Column({ type: "varchar", length: 50, nullable: true, name: "meta_template_id" })
  metaTemplateId!: string | null;

  @Column({ type: "varchar", length: 20, default: "PENDING", name: "status" })
  status!: WhatsappTemplateStatusValue;

  @Column({ type: "varchar", length: 100, nullable: true, name: "rejected_reason" })
  rejectedReason!: string | null;

  @Column({ type: "varchar", length: 20, nullable: true, name: "quality_score" })
  qualityScore!: string | null;

  @Column({ type: "timestamp", nullable: true, name: "fecha_ultima_sincronizacion" })
  lastSyncedAt!: Date | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "fecha_actualizacion", default: null, onUpdate: "CURRENT_TIMESTAMP", nullable: true })
  updatedAt!: Date;
}
