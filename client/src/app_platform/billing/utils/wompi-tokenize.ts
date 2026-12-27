import { EncryptJWT, importSPKI } from "jose";
import type { WompiAcceptance, WompiCardForm, WompiCardToken } from "../types/wompi";

const digitsOnly = (value: string): string => value.replace(/\D/g, "");

const authHeaders = (publicKey: string): HeadersInit => ({
  Authorization: `Bearer ${publicKey}`,
  "Content-Type": "application/json",
});

// La tarjeta viaja cifrada (JWE) del navegador directo a Wompi; RepairOps solo
// recibe el token resultante, nunca el número ni el CVC.
export const tokenizeCard = async (
  { apiUrl, publicKey, tokenizationKey }: Pick<
    WompiAcceptance,
    "apiUrl" | "publicKey" | "tokenizationKey"
  >,
  card: WompiCardForm,
): Promise<WompiCardToken> => {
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
    headers: authHeaders(publicKey),
    body: JSON.stringify({ payload }),
  });
  if (!response.ok)
    throw new Error("Wompi rechazó los datos de la tarjeta. Revísalos e intenta de nuevo.");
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

export const fullExpYear = (twoDigits: string): number => 2000 + Number(twoDigits.slice(-2));
