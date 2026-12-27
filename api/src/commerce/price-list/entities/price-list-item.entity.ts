import { Entity, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Supplier } from "../../suppliers/entities/supplier.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

@Entity("price_list_items")
@Index("IDX_price_list_items_id_proveedor", ["supplierId"])
@Index("IDX_price_list_items_tenant", ["tenantId"])
@Index("IDX_price_list_items_tenant_brand_model", ["tenantId", "brand", "model"])
// Indices GIN trigram (pg_trgm, migracion 029): TypeORM no sabe declararlos, se ignoran en la sincronizacion.
@Index("IDX_price_list_items_marca_trgm", { synchronize: false })
@Index("IDX_price_list_items_modelo_trgm", { synchronize: false })
@Index("IDX_price_list_items_marca_plegado_trgm", { synchronize: false })
@Index("IDX_price_list_items_modelo_plegado_trgm", { synchronize: false })
export class PriceListItem extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_price_list_items_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 100, nullable: false, name: "marca" })
  brand!: string;

  @Column({ type: "varchar", length: 255, nullable: false, name: "modelo" })
  model!: string;

  @Column({ type: "decimal", precision: 10, scale: 2, name: "precio" })
  price!: string;

  @Column({ type: "bigint", nullable: false, name: "id_proveedor" })
  supplierId!: string;

  @ManyToOne(() => Supplier, { nullable: false, onDelete: "CASCADE", eager: false })
  @JoinColumn({ name: "id_proveedor" })
  supplier!: Supplier;

  @CreateDateColumn({
    name: "fecha_creacion",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;

  @UpdateDateColumn({
    name: "fecha_actualizacion",
    default: null,
    onUpdate: "CURRENT_TIMESTAMP",
    nullable: true,
  })
  updatedAt!: Date;
}
