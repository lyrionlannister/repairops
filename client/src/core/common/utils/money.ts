import type { ScaledDecimal } from "../types/decimal";

const DECIMAL = /^(-?)(\d*)(?:\.(\d*))?$/;

const parseDecimal = (value: string | number | null | undefined): ScaledDecimal => {
  const match = DECIMAL.exec(String(value ?? "").trim());
  if (!match) return { units: 0n, scale: 0 };
  const fraction = match[3] ?? "";
  const units = BigInt(`${match[2]}${fraction}` || "0");
  return { units: match[1] ? -units : units, scale: fraction.length };
};

// Mitad hacia arriba, alejándose de cero: igual que ROUND_HALF_UP en el servidor.
const roundToCents = ({ units, scale }: ScaledDecimal): number => {
  if (scale <= 2) return Number(units * 10n ** BigInt(2 - scale));
  const divisor = 10n ** BigInt(scale - 2);
  const absolute = units < 0n ? -units : units;
  const rounded = Number((absolute * 2n + divisor) / (divisor * 2n));
  return units < 0n ? -rounded : rounded;
};

const multiply = (a: ScaledDecimal, b: ScaledDecimal): ScaledDecimal => ({
  units: a.units * b.units,
  scale: a.scale + b.scale,
});

export const toCents = (value: string | number | null | undefined): number =>
  roundToCents(parseDecimal(value));

export const lineCents = (unitPrice: string | number, quantity: string | number): number =>
  roundToCents(multiply(parseDecimal(unitPrice), parseDecimal(quantity)));

export const percentCents = (cents: number, percent: string | number): number => {
  const rate = parseDecimal(percent);
  return roundToCents({ units: BigInt(cents) * rate.units, scale: rate.scale + 4 });
};

export const sumCents = (values: Array<string | number | null | undefined>): number =>
  values.reduce<number>((sum, value) => sum + toCents(value), 0);

export const centsToAmount = (cents: number): string => {
  const absolute = String(Math.abs(cents)).padStart(3, "0");
  return `${cents < 0 ? "-" : ""}${absolute.slice(0, -2)}.${absolute.slice(-2)}`;
};
