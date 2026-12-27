import { Entity, Column, CreateDateColumn, ManyToOne, JoinColumn, Index, Unique, Check } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { Branch } from "../../../identity/branches/entities/branch.entity.js";

export type CashSessionStatus = "open" | "closed";

@Entity("cash_sessions")
@Check("CHK_cash_sessions_estado", `"estado" IN ('open', 'closed')`)
@Index("IDX_cash_sessions_tenant", ["tenantId"])
@Index("IDX_cash_sessions_local", ["localId"])
@Index("IDX_cash_sessions_tenant_closed", ["tenantId", "closedAt"])
@Unique("UQ_cash_sessions_tenant_numero_corte", ["tenantId", "cutNumber"])
@Index("UQ_cash_sessions_one_open_per_local", ["tenantId", "localId"], {
  unique: true,
  where: "estado = 'open'",
})
export class CashSession extends BaseEntity {
  @Column({ type: "bigint", nullable: false, name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_cash_sessions_tenant" })
  tenant?: Tenant;

  @Column({ type: "bigint", nullable: false, name: "local_id" })
  localId!: string;

  // NO ACTION: una sucursal con datos no se borra, se desactiva.
  @ManyToOne(() => Branch, { onDelete: "NO ACTION" })
  @JoinColumn({ name: "local_id", foreignKeyConstraintName: "FK_cash_sessions_local" })
  branch?: Branch;

  @Column({ type: "bigint", nullable: true, name: "id_empleado_apertura" })
  openedByEmployeeId?: string | null;

  @Column({ type: "decimal", precision: 10, scale: 2, name: "saldo_apertura" })
  openingBalance!: string;

  @Column({ type: "decimal", precision: 10, scale: 2, nullable: true, name: "saldo_cierre" })
  closingBalance?: string | null;

  @Column({ type: "varchar", length: 10, default: "open", name: "estado" })
  status!: CashSessionStatus;

  // Snapshot inmutable del cierre -- igual criterio que Sale: una vez
  // cerrada, la sesión no se reabre ni esta columna se recalcula despues.
  // Un error de caja se corrige con un CashMovement nuevo, nunca editando
  // variance a mano (SPEC-fase3-pos-dinero.md).
  @Column({ type: "decimal", precision: 10, scale: 2, nullable: true, name: "diferencia" })
  variance?: string | null;

  @Column({ type: "text", nullable: true, name: "motivo_diferencia" })
  varianceReason?: string | null;

  @Column({ type: "bigint", nullable: true, name: "id_empleado_autoriza_diferencia" })
  varianceAuthorizedByEmployeeId?: string | null;

  @CreateDateColumn({ name: "fecha_apertura", default: () => "CURRENT_TIMESTAMP" })
  openedAt!: Date;

  @Column({ type: "timestamp", nullable: true, name: "fecha_cierre" })
  closedAt?: Date | null;

  // Folio del corte: se asigna al cerrar la sesion (una sesion abierta todavia no es corte).
  @Column({ type: "int", nullable: true, name: "numero_corte" })
  cutNumber?: number | null;

  @Column({ type: "bigint", nullable: true, name: "id_empleado_cierre" })
  closedByEmployeeId?: string | null;
}
