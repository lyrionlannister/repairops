import { centsToAmount, lineCents } from "@common/utils/money";

export const MAX_EXTRAS = 1000;

/** `null` si el texto no es un entero de 1 a 1000. */
export const parseQuantity = (value: string): number | null => {
  if (!/^\d{1,4}$/.test(value)) return null;
  const quantity = Number(value);
  return quantity >= 1 && quantity <= MAX_EXTRAS ? quantity : null;
};

export const extraTotal = (unitPrice: string, quantity: number): string =>
  centsToAmount(lineCents(unitPrice, quantity));
