import { Check, Column, Entity } from "typeorm";
import { BaseEntity } from "../../../core/common/entities/base.entity.js";

/** Planes que un taller puede contratar. */
export const PAID_PLAN_KEYS = ["basico", "crecimiento", "cadena"] as const;

export type PlanKey = (typeof PAID_PLAN_KEYS)[number] | "platform";

// Catálogo de la plataforma: sin tenant_id a propósito, igual que las plantillas de
// sistema. Las filas las inserta la migración CreatePlans.
@Entity("plans")
@Check(
  "CHK_plans_limits",
  `("max_users" IS NULL OR "max_users" > 0) AND ("max_branches" IS NULL OR "max_branches" > 0) AND ("max_roles" IS NULL OR "max_roles" > 0)`,
)
@Check(
  "CHK_plans_whatsapp_quota",
  `"whatsapp_monthly_quota" IS NULL OR "whatsapp_monthly_quota" > 0`,
)
export class Plan extends BaseEntity {
  @Column({ type: "varchar", length: 30, unique: true, name: "key" })
  key!: PlanKey;

  @Column({ type: "varchar", length: 60, name: "nombre" })
  name!: string;

  // null = sin límite.
  @Column({ type: "integer", nullable: true, name: "max_users" })
  maxUsers!: number | null;

  @Column({ type: "integer", nullable: true, name: "max_branches" })
  maxBranches!: number | null;

  // Máximo de roles personalizados del taller (los 4 del sistema no cuentan).
  // null = sin límite; valor por defecto para todos los planes hasta ajustarlo.
  @Column({ type: "integer", nullable: true, name: "max_roles" })
  maxRoles!: number | null;

  @Column({ type: "boolean", default: true, name: "publico" })
  isPublic!: boolean;

  // null = sin límite (platform); con cuenta propia de WhatsApp tampoco aplica,
  // sin importar este valor (ver WhatsappQuotaService).
  @Column({ type: "integer", nullable: true, name: "whatsapp_monthly_quota" })
  whatsappMonthlyQuota!: number | null;
}
