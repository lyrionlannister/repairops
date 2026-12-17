import { graphFetch, WhatsappGraphApiError } from "./graph-http.js";
import { listTemplates } from "./graph-templates.client.js";

// Valida credenciales de una cuenta propia por taller (ver plan Fase 4,
// Checkpoint 6) ANTES de guardarlas: confirma que el token tiene permiso
// sobre phoneNumberId y acceso al wabaId dado, sin persistir nada todavia.
// Numero visible de la cuenta (ej. "+52 1 55 1234 5678") reducido a digitos: es lo que
// va en https://wa.me/<numero>. Falla con claridad si Meta no lo devuelve.
export async function getDisplayPhoneNumber(phoneNumberId: string, accessToken: string): Promise<string> {
  const body = await graphFetch<{ display_phone_number?: string } | null>(
    `/${phoneNumberId}?fields=display_phone_number`,
    accessToken,
  );
  const digits = String(body?.display_phone_number ?? "").replace(/\D/g, "");
  if (!digits) {
    throw new WhatsappGraphApiError("Meta no devolvió display_phone_number para la cuenta", 502, body);
  }
  return digits;
}

export async function verifyAccountCredentials(
  wabaId: string,
  phoneNumberId: string,
  accessToken: string,
): Promise<void> {
  const phoneCheck = await graphFetch<{ id?: string } | null>(`/${phoneNumberId}?fields=id`, accessToken);
  if (phoneCheck?.id !== phoneNumberId) {
    throw new WhatsappGraphApiError(
      "El token no tiene permiso sobre ese número de WhatsApp",
      403,
      phoneCheck,
    );
  }
  await listTemplates(wabaId, accessToken);
}

// Sin esta suscripción Meta no manda a nuestro webhook los eventos de la WABA
// (mensajes ni estados de plantilla). Idempotente del lado de Meta.
export async function subscribeAppToWaba(wabaId: string, accessToken: string): Promise<void> {
  await graphFetch<{ success?: boolean }>(`/${wabaId}/subscribed_apps`, accessToken, { method: "POST" });
}
