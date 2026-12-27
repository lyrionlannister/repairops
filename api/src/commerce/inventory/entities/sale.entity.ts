import { Entity, Column, CreateDateColumn, Index, Unique, ManyToOne, JoinColumn, Check } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { Branch } from "../../../identity/branches/entities/branch.entity.js";

export type SaleOrigin = "counter" | "repair_note" | "quote";

@Entity("sales")
@Check("CHK_sales_origen", `"origen" IN ('counter', 'repair_note', 'quote')`)
@Index("IDX_sales_tenant_created", ["tenantId", "createdAt"])
@Unique(["tenantId", "saleNumber"])
@Unique(["tenantId", "idempotencyKey"])
@Index("IDX_sales_local", ["localId"])
@Index("IDX_sales_customer", ["customerId"])
// Indices GIN trigram (pg_trgm, migracion 029): TypeORM no sabe declararlos, se ignoran en la sincronizacion.
@Index("IDX_sales_nombre_cliente_trgm", { synchronize: false })
export class Sale extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_sales_tenant" })
  tenant?: Tenant;

  @Column({ type: "bigint", nullable: false, name: "local_id" })
  localId!: string;

  // NO ACTION: una sucursal con datos no se borra, se desactiva.
  @ManyToOne(() => Branch, { onDelete: "NO ACTION" })
  @JoinColumn({ name: "local_id", foreignKeyConstraintName: "FK_sales_local" })
  branch?: Branch;

  @Column({ type: "int", name: "numero_venta" })
  saleNumber!: number;

  @Column({ type: "bigint", nullable: true, name: "customer_id" })
  customerId!: string | null;

  @Column({ type: "varchar", length: 255, nullable: true, name: "nombre_cliente" })
  customerName!: string | null;

  // Caja obligatoria para cobrar (cap. 3 del plan: "sin sesión de caja no
  // hay cobro") -- SaleService.create lo exige antes de crear la venta.
  @Column({ type: "bigint", nullable: false, name: "id_sesion_caja" })
  cashSessionId!: string;

  @Column({ type: "varchar", length: 20, default: "counter", name: "origen" })
  origin!: SaleOrigin;

  @Column({ type: "decimal", precision: 10, scale: 2, name: "subtotal" })
  subtotal!: string;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0, name: "monto_descuento" })
  discountAmount!: string;

  @Column({ type: "decimal", precision: 10, scale: 2, default: 0, name: "monto_impuesto" })
  taxAmount!: string;

  @Column({ type: "decimal", precision: 10, scale: 2, name: "valor_total" })
  totalValue!: string;

  @Column({ type: "bigint", nullable: true, name: "id_empleado_creador" })
  createdByEmployeeId!: string | null;

  // Un doble clic en "Cobrar" manda la misma clave dos veces -- la segunda
  // llamada encuentra esta fila por UNIQUE y devuelve la venta existente en
  // vez de crear una segunda (ver SaleService.create). Unico POR TENANT
  // (@Unique(["tenantId","idempotencyKey"]) arriba), no global -- un
  // UNIQUE sin scope de tenant es el ítem 8 del checklist db-schema-design.
  @Column({ type: "varchar", length: 100, nullable: true, name: "idempotency_key" })
  idempotencyKey!: string | null;

  @Column({ type: "varchar", length: 64, nullable: true, name: "idempotency_hash" })
  idempotencyHash?: string | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
