import type { BillingCharge } from "../entities/billing-charge.entity.js";

export type ChargeKind = "subscription" | "extra" | "whatsapp";

/** A qué corresponde un cobro: la suscripción (incluye prorrateos), un extra o un paquete. */
export function chargeKind({
  chargeType,
  itemCode,
}: Pick<BillingCharge, "chargeType" | "itemCode">): ChargeKind {
  if (chargeType === "subscription" || chargeType === "proration") return "subscription";
  return itemCode.startsWith("whatsapp-") ? "whatsapp" : "extra";
}
