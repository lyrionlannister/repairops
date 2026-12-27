import { createHash, timingSafeEqual } from "node:crypto";
import { optionalEnv, requiredEnv } from "../../../core/config/env.js";

// Único lugar que habla con la API de Wompi. Mismo criterio que
// stripe.client.ts: funciones planas sin estado, consumidas solo por Services.
// Ningún PAN ni CVC pasa por aquí: la tarjeta la tokeniza el navegador con la
// llave pública y al backend solo llega el token.

export type WompiTransactionStatus = "PENDING" | "APPROVED" | "DECLINED" | "VOIDED" | "ERROR";

export interface WompiTransaction {
  id: string;
  status: WompiTransactionStatus;
  reference: string;
  amount_in_cents: number;
  currency: string;
  status_message?: string | null;
  payment_source_id?: number | null;
}

export interface WompiAcceptanceTokens {
  acceptanceToken: string;
  acceptancePermalink: string;
  personalDataAuthToken: string;
  personalDataAuthPermalink: string;
}

export type WompiPaymentSourceApiStatus = "PENDING" | "AVAILABLE" | "DECLINED" | "ERROR";

export interface WompiThreeDsAuth {
  current_step?: string;
  current_step_status?: string;
  three_ds_method_data?: string | null;
}

export interface WompiPaymentSourceData {
  id: number;
  status: WompiPaymentSourceApiStatus;
  extra?: { three_ds_auth?: WompiThreeDsAuth | null } | null;
}

// Todos los valores como texto: Wompi rechaza números aquí.
export interface WompiBrowserInfo {
  browser_color_depth: string;
  browser_screen_height: string;
  browser_screen_width: string;
  browser_language: string;
  browser_user_agent: string;
  browser_tz: string;
}

// Solo status y tipo: el cuerpo de Wompi puede traer datos del pagador.
export class WompiRequestError extends Error {
  constructor(
    readonly status: number,
    path: string,
    errorType: string,
  ) {
    super(`Wompi respondió ${status} en ${path} (${errorType})`);
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

export interface WompiEvent {
  event: string;
  data: Record<string, unknown>;
  environment: string;
  signature: { properties: string[]; checksum: string };
  timestamp: number;
  sent_at: string;
}

export function apiUrl(): string {
  return optionalEnv("WOMPI_API_URL", "https://sandbox.wompi.co/v1");
}

export function wompiPublicKey(): string {
  return requiredEnv("WOMPI_PUBLIC_KEY");
}

async function request<T>(path: string, init: RequestInit & { auth: "public" | "private" }) {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (init.auth === "private") {
    headers.set("Authorization", `Bearer ${requiredEnv("WOMPI_PRIVATE_KEY")}`);
  } else {
    headers.set("x-merchant-public-key", wompiPublicKey());
  }
  const response = await fetch(`${apiUrl()}${path}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => null)) as { data?: T; error?: unknown } | null;
  if (!response.ok || !body?.data) {
    const errorType =
      body && typeof body.error === "object" && body.error !== null && "type" in body.error
        ? String(body.error.type)
        : "desconocido";
    throw new WompiRequestError(response.status, path, errorType);
  }
  return body.data;
}

export async function getAcceptanceTokens(): Promise<WompiAcceptanceTokens> {
  const data = await request<{
    presigned_acceptance: { acceptance_token: string; permalink: string };
    presigned_personal_data_auth: { acceptance_token: string; permalink: string };
  }>("/merchants/info", { method: "GET", auth: "public" });
  return {
    acceptanceToken: data.presigned_acceptance.acceptance_token,
    acceptancePermalink: data.presigned_acceptance.permalink,
    personalDataAuthToken: data.presigned_personal_data_auth.acceptance_token,
    personalDataAuthPermalink: data.presigned_personal_data_auth.permalink,
  };
}

// Wompi la sirve sin cabecera CORS: el navegador no puede pedirla y la recibe de este API.
export async function getTokenizationKey(): Promise<string> {
  const data = await request<{ publicKey: string }>("/tokens/keys/tokenization", {
    method: "GET",
    auth: "public",
    headers: { Authorization: `Bearer ${wompiPublicKey()}` },
  });
  return data.publicKey;
}

export interface CreatePaymentSourceInput {
  type: "CARD" | "NEQUI";
  token: string;
  customerEmail: string;
  acceptanceToken: string;
  acceptPersonalAuth: string;
  // Solo CARD: 3DS no aplica a Nequi.
  threeDs: { fullName: string; browserInfo: WompiBrowserInfo } | null;
}

export async function createPaymentSource(
  input: CreatePaymentSourceInput,
): Promise<WompiPaymentSourceData> {
  return request<WompiPaymentSourceData>("/payment_sources", {
    method: "POST",
    auth: "private",
    body: JSON.stringify({
      type: input.type,
      token: input.token,
      customer_email: input.customerEmail,
      acceptance_token: input.acceptanceToken,
      accept_personal_auth: input.acceptPersonalAuth,
      ...(input.threeDs
        ? {
            is_three_ds: true,
            customer_data: {
              full_name: input.threeDs.fullName,
              browser_info: input.threeDs.browserInfo,
            },
          }
        : {}),
    }),
  });
}

export async function getPaymentSource(wompiSourceId: string): Promise<WompiPaymentSourceData> {
  return request<WompiPaymentSourceData>(`/payment_sources/${encodeURIComponent(wompiSourceId)}`, {
    method: "GET",
    auth: "private",
  });
}

// "<Referencia><MontoEnCentavos><Moneda>[<Expiración>]<SecretoIntegridad>", en ese orden.
export function integritySignature(
  reference: string,
  amountInCents: string,
  currency: string,
  expirationTime = "",
) {
  return createHash("sha256")
    .update(
      `${reference}${amountInCents}${currency}${expirationTime}${requiredEnv("WOMPI_INTEGRITY_SECRET")}`,
    )
    .digest("hex");
}

export interface CreateSourceTransactionInput {
  reference: string;
  amountInCents: string;
  currency: string;
  customerEmail: string;
  paymentSourceId: number;
}

// Cobro con fuente guardada: `recurrent: true` marca la transacción COF de
// monto periódico, que es lo que habilita el cobro sin el titular presente.
export async function createSourceTransaction(
  input: CreateSourceTransactionInput,
): Promise<WompiTransaction> {
  return request<WompiTransaction>("/transactions", {
    method: "POST",
    auth: "private",
    body: JSON.stringify({
      amount_in_cents: Number(input.amountInCents),
      currency: input.currency,
      signature: integritySignature(input.reference, input.amountInCents, input.currency),
      customer_email: input.customerEmail,
      payment_method: { installments: 1 },
      reference: input.reference,
      payment_source_id: input.paymentSourceId,
      recurrent: true,
    }),
  });
}

export async function findTransactionsByReference(reference: string): Promise<WompiTransaction[]> {
  const params = new URLSearchParams({ reference });
  return request<WompiTransaction[]>(`/transactions?${params.toString()}`, {
    method: "GET",
    auth: "private",
  });
}

export interface WebCheckoutInput {
  reference: string;
  amountInCents: string;
  currency: string;
  redirectUrl: string;
  customerEmail: string | null;
  expiresAt: Date | null;
}

// Pago manual (Visa, PSE, Nequi o un reintento del taller): la URL lleva todo
// firmado con el secreto de integridad, así que el monto no se puede alterar.
export function webCheckoutUrl(input: WebCheckoutInput): string {
  const expirationTime = input.expiresAt?.toISOString();
  const params = new URLSearchParams({
    "public-key": wompiPublicKey(),
    currency: input.currency,
    "amount-in-cents": input.amountInCents,
    reference: input.reference,
    "signature:integrity": integritySignature(
      input.reference,
      input.amountInCents,
      input.currency,
      expirationTime,
    ),
    "redirect-url": input.redirectUrl,
  });
  if (expirationTime) params.set("expiration-time", expirationTime);
  if (input.customerEmail) params.set("customer-data:email", input.customerEmail);
  return `${optionalEnv("WOMPI_CHECKOUT_URL", "https://checkout.wompi.co/p/")}?${params.toString()}`;
}

function valueAt(data: Record<string, unknown>, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        node !== null && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined,
      data,
    );
}

// Las properties firmadas siempre apuntan a escalares; un objeto ahí
// produce un checksum que no coincide y el evento se rechaza.
function scalarText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

// Las properties cambian por evento: siempre se leen del propio evento, nunca
// se asumen fijas (lo exige la documentación de Wompi).
export function isValidEventChecksum(event: WompiEvent, secret: string): boolean {
  if (!Array.isArray(event.signature?.properties) || typeof event.signature.checksum !== "string") {
    return false;
  }
  const values = event.signature.properties.map((path) => scalarText(valueAt(event.data, path)));
  const expected = createHash("sha256")
    .update(`${values.join("")}${event.timestamp}${secret}`)
    .digest("hex");
  const received = event.signature.checksum.toLowerCase();
  return (
    expected.length === received.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(received))
  );
}
