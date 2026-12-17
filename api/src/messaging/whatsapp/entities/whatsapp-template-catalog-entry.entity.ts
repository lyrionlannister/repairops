import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, Unique, UpdateDateColumn } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import type {
  TemplateComponent,
  TemplateHeaderValue,
  WhatsappTemplateCategory,
} from "../types/whatsapp-template.types.js";

export type { WhatsappTemplateCategory } from "../types/whatsapp-template.types.js";

// `tenantId` NULL = plantilla de plataforma (vive en la WABA de plataforma y
// la administra el admin de plataforma); con valor = plantilla de un taller
// con cuenta propia. Dos NULL nunca chocan en un UNIQUE normal: la unicidad
// de las filas de plataforma la dan los índices parciales.
@Entity("whatsapp_template_catalog_entries")
@Unique("UQ_wa_template_catalog_tenant_key_language", ["tenantId", "key", "language"])
@Unique("UQ_wa_template_catalog_tenant_meta_name_language", ["tenantId", "metaName", "language"])
@Index("UQ_wa_template_catalog_system_key_language", ["key", "language"], { unique: true, where: '"tenant_id" IS NULL' })
@Index("UQ_wa_template_catalog_system_meta_name_language", ["metaName", "language"], {
  unique: true,
  where: '"tenant_id" IS NULL',
})
@Index("IDX_whatsapp_template_catalog_entries_imported_from_id", ["importedFromId"])
export class WhatsappTemplateCatalogEntry extends BaseEntity {
  @Column({ type: "bigint", nullable: true, name: "tenant_id" })
  tenantId!: string | null;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_whatsapp_template_catalog_entries_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 100, nullable: false, name: "key" })
  key!: string;

  @Column({ type: "varchar", length: 100, nullable: false, name: "meta_name" })
  metaName!: string;

  @Column({
    type: "enum",
    enum: ["UTILITY", "MARKETING", "AUTHENTICATION"],
    enumName: "whatsapp_template_category",
    name: "category",
  })
  category!: WhatsappTemplateCategory;

  @Column({ type: "varchar", length: 20, nullable: false, name: "language" })
  language!: string;

  @Column({ type: "jsonb", nullable: false, name: "components" })
  components!: TemplateComponent[];

  // Lo que se manda en el encabezado de cada envío (archivo guardado o
  // ubicación); el `header_handle` de los componentes solo sirve para que
  // Meta revise la plantilla.
  @Column({ type: "jsonb", nullable: true, name: "header_value" })
  headerValue!: TemplateHeaderValue | null;

  @Column({ type: "bigint", nullable: true, name: "imported_from_id" })
  importedFromId!: string | null;

  @ManyToOne(() => WhatsappTemplateCatalogEntry, { onDelete: "SET NULL" })
  @JoinColumn({ name: "imported_from_id", foreignKeyConstraintName: "FK_whatsapp_template_catalog_entries_imported_from" })
  importedFrom?: WhatsappTemplateCatalogEntry;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "fecha_actualizacion", default: null, onUpdate: "CURRENT_TIMESTAMP", nullable: true })
  updatedAt!: Date;
}
