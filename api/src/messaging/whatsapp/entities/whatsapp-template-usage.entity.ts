import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, Unique, UpdateDateColumn } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { WhatsappTemplateCatalogEntry } from "./whatsapp-template-catalog-entry.entity.js";

// Qué plantilla aprobada usa el taller para cada evento. Un taller en la
// cuenta de plataforma apunta a plantillas de plataforma; uno con cuenta
// propia, a las suyas.
@Entity("whatsapp_template_usages")
@Unique("UQ_whatsapp_template_usages_tenant_trigger", ["tenantId", "triggerEvent"])
@Index("IDX_whatsapp_template_usages_catalog_entry_id", ["catalogEntryId"])
export class WhatsappTemplateUsage extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_whatsapp_template_usages_tenant" })
  tenant?: Tenant;

  @Column({ type: "bigint", nullable: false, name: "catalog_entry_id" })
  catalogEntryId!: string;

  @ManyToOne(() => WhatsappTemplateCatalogEntry, { onDelete: "CASCADE" })
  @JoinColumn({ name: "catalog_entry_id", foreignKeyConstraintName: "FK_whatsapp_template_usages_catalog_entry" })
  catalogEntry?: WhatsappTemplateCatalogEntry;

  @Column({ type: "varchar", length: 100, nullable: false, name: "trigger_event" })
  triggerEvent!: string;

  @Column({ type: "boolean", nullable: false, default: true, name: "enabled" })
  enabled!: boolean;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "fecha_actualizacion", default: null, onUpdate: "CURRENT_TIMESTAMP", nullable: true })
  updatedAt!: Date;
}
