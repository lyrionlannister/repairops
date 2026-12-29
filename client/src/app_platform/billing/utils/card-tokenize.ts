import { EncryptJWT, importSPKI } from "jose";
import type { CardForm, CardToken, TokenizationData } from "../types/payment-method";

const digitsOnly = (value: string): string => value.replace(/\D/g, "");

const TEXT_FIELDS = [
  "publicKey",
  "tokenizationKey",
  "acceptanceToken",
  "personalDataToken",
] as const;
const URL_FIELDS = ["apiUrl", "acceptanceLink", "personalDataLink"] as const;

export const isHttpsUrl = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith("https://");

/**
 * Valida el `data` con que se registra una tarjeta desde el navegador.
 *
 * @throws {Error} Si falta un campo o un enlace no es `https`.
 */
export const tokenizationData = (data: Record<string, unknown>): TokenizationData => {
  const valid =
    TEXT_FIELDS.every((field) => typeof data[field] === "string" && data[field] !== "") &&
    URL_FIELDS.every((field) => isHttpsUrl(data[field]));
  if (!valid) throw new Error("No se pudo preparar el registro de la tarjeta.");
  return data as unknown as TokenizationData;
};

/**
 * La tarjeta viaja cifrada (JWE) del navegador directo al procesador de pagos; RepairOps solo
 * recibe el token resultante, nunca el número ni el CVC.
 */
export const tokenizeCard = async (
  { apiUrl, publicKey, tokenizationKey }: TokenizationData,
  card: CardForm,
): Promise<CardToken> => {
  const key = await importSPKI(tokenizationKey, "RSA-OAEP-256");
  const payload = await new EncryptJWT({
    number: digitsOnly(card.number),
    cvc: digitsOnly(card.cvc),
    exp_month: digitsOnly(card.expMonth).padStart(2, "0"),
    exp_year: digitsOnly(card.expYear).slice(-2),
    card_holder: card.cardHolder.trim(),
  })
    .setProtectedHeader({ alg: "RSA-OAEP-256", enc: "A256GCM" })
    .encrypt(key);

  const response = await fetch(`${apiUrl}/tokens/cards`, {
    method: "POST",
    headers: { Authorization: `Bearer ${publicKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ payload }),
  });
  if (!response.ok)
    throw new Error("No se aceptaron los datos de la tarjeta. Revísalos e intenta de nuevo.");
  const body = (await response.json()) as {
    data: { id: string; brand: string; last_four: string; exp_month: string; exp_year: string };
  };
  return {
    id: body.data.id,
    brand: body.data.brand,
    lastFour: body.data.last_four,
    expMonth: body.data.exp_month,
    expYear: body.data.exp_year,
  };
};

export const formatCardNumber = (value: string): string =>
  digitsOnly(value)
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, "$1 ");

export const sanitizeDigits = (value: string, max: number): string =>
  digitsOnly(value).slice(0, max);
