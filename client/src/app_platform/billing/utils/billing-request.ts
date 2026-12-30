import { readApiError } from "@common/utils/api-error";
import type { ApiClient, BillingFailure, BillingResult } from "../types/billing-action";

/** Traduce una respuesta de error de las rutas de cobro. */
export const billingFailure = async (response: Response): Promise<BillingFailure> => {
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: string } | null;
  if (body?.code === "FISCAL_PROFILE_REQUIRED") return { kind: "fiscal_profile_required" };
  if (body?.code === "BILLING_UNAVAILABLE") return { kind: "unavailable" };
  return {
    kind: "error",
    message: await readApiError(response, "No se pudo completar la solicitud. Intenta de nuevo."),
  };
};

/**
 * POST de cobro de una acción del usuario. Lleva una `Idempotency-Key` nueva y, si la red
 * falla, se repite una vez con la misma clave para que no cobre dos veces.
 */
export const postBilling = async (
  api: ApiClient,
  path: string,
  body?: object,
): Promise<BillingResult> => {
  const options: RequestInit = {
    method: "POST",
    headers: {
      "Idempotency-Key": crypto.randomUUID(),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
  const send = () => api(path, options);
  try {
    const response = await send().catch(send);
    return response.ok ? { kind: "ok", response } : billingFailure(response);
  } catch {
    return { kind: "error", message: "No se pudo contactar al servidor." };
  }
};
