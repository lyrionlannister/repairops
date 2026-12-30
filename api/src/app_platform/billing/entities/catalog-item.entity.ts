import { Check, Column, Entity, Unique } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";

export const CATALOG_ITEM_KINDS = ["plan", "package", "top_up"] as const;
export type CatalogItemKind = (typeof CATALOG_ITEM_KINDS)[number];

/** Precio publicado en el catálogo central. Los montos y la tasa son strings decimales. */
export interface CatalogPrice {
  id: string;
  country: string;
  currency: string;
  amount: string | null;
  minAmount: string | null;
  maxAmount: string | null;
  taxCode: string;
  taxRate: string;
  unitMeasureCode: string;
  validFrom: string;
}

/** Copia local de un artículo del catálogo central, igual para todos los talleres. */
@Entity("catalog_items")
@Unique("UQ_catalog_items_item_code", ["itemCode"])
@Check("CHK_catalog_items_kind", `"kind" IN ('plan', 'package', 'top_up')`)
@Check("CHK_catalog_items_period", `"period" IS NULL OR "period" IN ('month', 'year')`)
export class CatalogItem extends BaseEntity {
  @Column({ type: "varchar", length: 100, name: "item_code" })
  itemCode!: string;

  @Column({ type: "varchar", length: 20, name: "kind" })
  kind!: CatalogItemKind;

  @Column({ type: "varchar", length: 200, name: "name" })
  name!: string;

  @Column({ type: "boolean", name: "active" })
  active!: boolean;

  @Column({ type: "varchar", length: 10, nullable: true, name: "period" })
  period!: "month" | "year" | null;

  @Column({ type: "integer", name: "trial_days", default: 0 })
  trialDays!: number;

  /** Una clave ausente significa ilimitado. */
  @Column({ type: "jsonb", name: "limits", default: {} })
  limits!: Record<string, number | boolean | string>;

  @Column({ type: "jsonb", name: "prices", default: [] })
  prices!: CatalogPrice[];

  /** Versión del catálogo central; una copia solo se reemplaza por una mayor. */
  @Column({ type: "integer", name: "version" })
  version!: number;
}
