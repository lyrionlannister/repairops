import { Check, Column, Entity, Unique } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";

/**
 * Copia local de la aplicación `repairops` del catálogo central. La tabla admite esa única
 * fila y es global: no pertenece a ningún taller.
 */
@Entity("catalog_application")
@Unique("UQ_catalog_application_name", ["name"])
@Check("CHK_catalog_application_name", `"name" = 'repairops'`)
export class CatalogApplication extends BaseEntity {
  @Column({ type: "varchar", length: 100, name: "name" })
  name!: string;

  @Column({ type: "boolean", name: "active" })
  active!: boolean;

  @Column({ type: "jsonb", name: "issuer_by_country", default: {} })
  issuerByCountry!: Record<string, string>;

  @Column({ type: "jsonb", name: "countries_without_invoicing", default: [] })
  countriesWithoutInvoicing!: string[];

  /** Versión del catálogo central; una copia solo se reemplaza por una mayor. */
  @Column({ type: "integer", name: "version" })
  version!: number;
}
