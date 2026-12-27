import { Entity, Column, CreateDateColumn, ManyToOne, JoinColumn, Index, Check } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

export type MovementType = "in" | "out" | "adjustment";
export type RelatedEntityType = "sale" | "repair_note" | "return" | "transfer" | "count" | "layaway" | "manual";

@Entity("inventory_movements")
@Check("CHK_inventory_movements_tipo_entidad_relacionada", `"tipo_entidad_relacionada" IN ('sale', 'repair_note', 'return', 'transfer', 'count', 'layaway', 'manual')`)
@Check("CHK_inventory_movements_tipo", `"tipo" IN ('in', 'out', 'adjustment')`)
@Index("IDX_inventory_movements_tenant", ["tenantId"])
@Index("IDX_inventory_movements_item_created", ["inventoryItemId", "createdAt"])
@Index("UQ_inventory_movements_idempotency", ["tenantId", "idempotencyKey"], {
  unique: true,
  where: "idempotency_key IS NOT NULL",
})
export class InventoryMovement extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @Column({ type: "varchar", length: 100, nullable: true, name: "idempotency_key" })
  idempotencyKey?: string | null;

  @Column({ type: "varchar", length: 64, nullable: true, name: "idempotency_hash" })
  idempotencyHash?: string | null;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_inventory_movements_tenant" })
  tenant?: Tenant;

  @Column({ type: "bigint", nullable: false, name: "id_item_inventario" })
  inventoryItemId!: string;

  @Column({ type: "varchar", length: 20, nullable: false, name: "tipo" })
  type!: MovementType;

  // Delta real aplicado a quantityOnHand: "in"/"out" siempre llegan aqui ya
  // normalizados a +/-, "adjustment" puede ser cualquier signo.
  @Column({ type: "int", nullable: false, name: "cantidad" })
  quantity!: number;

  @Column({ type: "varchar", length: 255, nullable: true, name: "motivo" })
  reason!: string | null;

  @Column({ type: "varchar", length: 20, default: "manual", name: "tipo_entidad_relacionada" })
  relatedEntityType!: RelatedEntityType;

  @Column({ type: "bigint", nullable: true, name: "id_entidad_relacionada" })
  relatedEntityId!: string | null;

  @Column({ type: "bigint", nullable: true, name: "id_empleado_creador" })
  createdByEmployeeId!: string | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
