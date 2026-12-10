import type { AlertProps } from "@common/props/alert-props";
import type { WompiPaymentSource } from "../types/wompi";

export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });

export const sourceLabel = (source: WompiPaymentSource): string =>
  source.type === "NEQUI"
    ? "Nequi"
    : `${source.brand ?? "Tarjeta"} terminada en ${source.lastFour ?? "••••"}`;

export const sourceExpiry = (source: WompiPaymentSource): string | null =>
  source.expMonth && source.expYear
    ? `Vence ${String(source.expMonth).padStart(2, "0")}/${String(source.expYear).slice(-2)}`
    : null;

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
        "Wompi nos avisará en unos minutos. Tu plan se actualiza solo cuando el pago quede aprobado.",
    };
  return null;
};
