import { Check, Column, CreateDateColumn, Entity } from "typeorm";
import { BaseEntity } from "../../../../core/common/entities/base.entity.js";
import type { BillingPriceInterval, BillingPriceKey } from "./billing-price-key.js";

// Catálogo COP de Colombia, sin tenant_id -- igual patrón que stripe_prices.
// Wompi no tiene catálogo propio: el precio vive solo aquí y RepairOps arma
// cada cobro con él. Se guarda la base sin IVA porque la factura de Factus la
// necesita desglosada; el CHECK amarra el total a base + IVA.
@Entity("wompi_prices")
@Check("CHK_wompi_prices_billing_interval", `"billing_interval" IN ('month', 'year', 'one_time')`)
@Check("CHK_wompi_prices_messages_granted", `"messages_granted" IS NULL OR "messages_granted" > 0`)
@Check("CHK_wompi_prices_currency", `"currency" = 'COP'`)
@Check(
  "CHK_wompi_prices_amount",
  `"base_amount" > 0 AND "tax_rate" >= 0 AND "amount" = ROUND("base_amount" * (1 + "tax_rate" / 100), 2)`,
)
export class WompiPrice extends BaseEntity {
  @Column({ type: "varchar", length: 60, unique: true, name: "key" })
  key!: BillingPriceKey;

  @Column({ type: "decimal", precision: 12, scale: 2, name: "base_amount" })
  baseAmount!: string;

  // Porcentaje, ej. 19.00.
  @Column({ type: "decimal", precision: 5, scale: 2, name: "tax_rate" })
  taxRate!: string;

  // Total con IVA: lo que se cobra y lo que ve el taller.
  @Column({ type: "decimal", precision: 12, scale: 2, name: "amount" })
  amount!: string;

  @Column({ type: "varchar", length: 3, default: "COP", name: "currency" })
  currency!: string;

  @Column({ type: "varchar", length: 10, name: "billing_interval" })
  billingInterval!: BillingPriceInterval;

  // Solo filas whatsapp_pack_*.
  @Column({ type: "integer", nullable: true, name: "messages_granted" })
  messagesGranted!: number | null;

  @CreateDateColumn({ name: "fecha_creacion", default: () => "CURRENT_TIMESTAMP" })
  createdAt!: Date;
}
