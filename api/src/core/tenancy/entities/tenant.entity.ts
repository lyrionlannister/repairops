import { Entity, Check, Column, CreateDateColumn, UpdateDateColumn } from "typeorm";
import { BaseEntity } from "../../common/entities/base.entity.js";
import {
  BILLING_CURRENCIES,
  BILLING_PROVIDERS,
  TENANT_COUNTRIES,
  type BillingCurrency,
  type BillingProvider,
  type TenantCountry,
} from "../tenant-region.js";

// Pasarela y moneda se derivan del país, pero se guardan las tres (decisión
// de negocio): el CHECK impide una combinación que mezcle regiones.
@Entity("tenants")
@Check(
  "CHK_tenants_billing_region",
  `("country" = 'MX' AND "billing_provider" = 'stripe' AND "currency" = 'MXN') OR ("country" = 'CO' AND "billing_provider" = 'wompi' AND "currency" = 'COP')`,
)
export class Tenant extends BaseEntity {
  @Column({ type: "varchar", length: 255, nullable: false, name: "nombre" })
  name!: string;

  @Column({ type: "enum", enum: TENANT_COUNTRIES, enumName: "tenant_country", name: "country" })
  country!: TenantCountry;

  @Column({
    type: "enum",
    enum: BILLING_PROVIDERS,
    enumName: "tenant_billing_provider",
    name: "billing_provider",
  })
  billingProvider!: BillingProvider;

  @Column({ type: "enum", enum: BILLING_CURRENCIES, enumName: "tenant_currency", name: "currency" })
  currency!: BillingCurrency;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;

  @UpdateDateColumn({
    name: "fecha_actualizacion",
    default: null,
    onUpdate: "CURRENT_TIMESTAMP",
    nullable: true,
  })
  updatedAt!: Date;
}
