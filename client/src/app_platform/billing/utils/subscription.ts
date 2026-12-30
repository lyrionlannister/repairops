import type { AlertProps } from "@common/props/alert-props";
import type { PlanSummary } from "../types/plan";
import type { PaymentMethod } from "../types/payment-method";
import { intervalLabel } from "./format";

export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });

export const methodLabel = (method: PaymentMethod): string =>
  method.brand === "NEQUI"
    ? "Nequi"
    : `${method.brand ?? "Tarjeta"} terminada en ${method.last4 ?? "••••"}`;

export const methodExpiry = (method: PaymentMethod): string | null =>
  method.expiryMonth && method.expiryYear
    ? `Vence ${method.expiryMonth.padStart(2, "0")}/${method.expiryYear.slice(-2)}`
    : null;

const periodEndDate = (summary: PlanSummary): string =>
  summary.currentPeriodEnd ? formatDate(summary.currentPeriodEnd) : "el final del periodo";

export const renewalSummary = (summary: PlanSummary): string => {
  if (summary.status === "past_due")
    return "Tu periodo terminó y falta el pago. Págalo para recuperar el acceso.";
  if (summary.status !== "trialing" && summary.status !== "active")
    return "Tu suscripción no está activa. Tus datos se conservan.";
  if (summary.cancelAtPeriodEnd)
    return `Cancelaste la renovación. Puedes usar RepairOps hasta el ${periodEndDate(summary)} y no haremos más cobros.`;
  if (summary.pendingPlan)
    return `El ${periodEndDate(summary)} cambias al plan ${summary.pendingPlan.name} ${intervalLabel(summary.pendingPlan.billingInterval)} y se cobra su precio.`;
  return `Tu plan se renueva el ${periodEndDate(summary)}.`;
};

export const cancelRenewalMessage = (summary: PlanSummary): string =>
  summary.status === "past_due"
    ? "Tu periodo ya terminó: la cancelación aplica de inmediato y no intentaremos más cobros. Tus datos se conservan."
    : `Podrás usar RepairOps hasta el ${periodEndDate(summary)}. Después no haremos más cobros y tus datos se conservan.`;

export const returnNotice = (
  params: URLSearchParams,
): Pick<AlertProps, "variant" | "title" | "message"> | null => {
  if (params.get("trial") === "started")
    return {
      variant: "success",
      title: "Tu prueba gratis comenzó",
      message:
        "Tienes 14 días sin costo. Registra una tarjeta para que tu plan siga activo al terminar.",
    };
  if (params.get("payment") === "processing")
    return {
      variant: "info",
      title: "Estamos confirmando tu pago",
      message:
        "La confirmación llega en unos minutos. Tu plan se actualiza solo cuando el pago quede aprobado.",
    };
  if (params.get("plan") === "scheduled")
    return {
      variant: "success",
      title: "Cambio de plan programado",
      message: "Tu plan actual sigue igual hasta que termine el periodo. No se cobró nada hoy.",
    };
  return null;
};
