import { Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, Unique } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";

export const PERSON_TYPES = ["natural", "legal"] as const;
export type PersonType = (typeof PERSON_TYPES)[number];

/** Datos del taller como receptor de sus facturas. Los campos exigidos dependen del país. */
@Entity("tenant_fiscal_profiles")
@Unique("UQ_tenant_fiscal_profiles_tenant", ["tenantId"])
@Check("CHK_tenant_fiscal_profiles_person_type", `"person_type" IN ('natural', 'legal')`)
export class TenantFiscalProfile extends BaseEntity {
  @Column({ type: "bigint", name: "tenant_id" })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: "CASCADE" })
  @JoinColumn({ name: "tenant_id", foreignKeyConstraintName: "FK_tenant_fiscal_profiles_tenant" })
  tenant?: Tenant;

  @Column({ type: "varchar", length: 2, name: "country" })
  country!: string;

  @Column({ type: "varchar", length: 10, name: "person_type" })
  personType!: PersonType;

  /** Código DIAN; nulo en México. */
  @Column({ type: "varchar", length: 2, nullable: true, name: "identification_type" })
  identificationType!: string | null;

  @Column({ type: "varchar", length: 20, name: "identification" })
  identification!: string;

  @Column({ type: "varchar", length: 200, name: "legal_name" })
  legalName!: string;

  /** Nulo en México. */
  @Column({ type: "varchar", length: 5, nullable: true, name: "municipality_code" })
  municipalityCode!: string | null;

  /** Nulo en Colombia. */
  @Column({ type: "varchar", length: 3, nullable: true, name: "tax_regime" })
  taxRegime!: string | null;

  /** Nulo en Colombia. */
  @Column({ type: "varchar", length: 5, nullable: true, name: "postal_code" })
  postalCode!: string | null;

  @Column({ type: "varchar", length: 254, name: "email" })
  email!: string;

  @CreateDateColumn({
    type: "timestamptz",
    name: "fecha_creacion",
    default: () => "CURRENT_TIMESTAMP",
  })
  createdAt!: Date;
}
