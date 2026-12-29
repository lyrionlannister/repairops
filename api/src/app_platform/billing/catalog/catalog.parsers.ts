import type { CatalogApplication } from "../entities/catalog-application.entity.js";
import {
  CATALOG_ITEM_KINDS,
  type CatalogItem,
  type CatalogPrice,
} from "../entities/catalog-item.entity.js";

export type CatalogApplicationData = Pick<
  CatalogApplication,
  "name" | "active" | "issuerByCountry" | "countriesWithoutInvoicing" | "version"
>;

export type CatalogItemData = Pick<
  CatalogItem,
  "itemCode" | "kind" | "name" | "active" | "period" | "trialDays" | "limits" | "prices" | "version"
>;

/** Claves de `limits` que se copian a la fila del plan; una ausente significa ilimitado. */
const PLAN_LIMIT_KEYS = ["maxUsers", "maxBranches", "maxRoles", "whatsappMonthlyQuota"] as const;

const APPLICATION_NAME = "repairops";
const MAX_INTEGER = 2_147_483_647;
const MONEY = /^\d+(\.\d{1,2})?$/;
const COUNTRY = /^[A-Z]{2}$/;
const CURRENCY = /^[A-Z]{3}$/;

/** Elemento del catálogo que no cumple el contrato. Nombra el campo, nunca su valor. */
export class InvalidCatalogElementError extends Error {
  constructor(readonly field: string) {
    super(`Elemento del catálogo inválido: ${field}`);
    this.name = "InvalidCatalogElementError";
  }
}

type Json = Record<string, unknown>;

function check(valid: boolean, field: string): void {
  if (!valid) throw new InvalidCatalogElementError(field);
}

function record(value: unknown, field: string): Json {
  check(typeof value === "object" && value !== null && !Array.isArray(value), field);
  return value as Json;
}

function text(value: unknown, field: string, maxLength = 200): string {
  check(typeof value === "string" && value.length > 0 && value.length <= maxLength, field);
  return value as string;
}

function matching(value: unknown, pattern: RegExp, field: string): string {
  check(typeof value === "string" && pattern.test(value), field);
  return value as string;
}

function flag(value: unknown, field: string): boolean {
  check(typeof value === "boolean", field);
  return value as boolean;
}

function integer(value: unknown, min: number, field: string): number {
  check(
    Number.isInteger(value) && (value as number) >= min && (value as number) <= MAX_INTEGER,
    field,
  );
  return value as number;
}

function list(value: unknown, field: string): unknown[] {
  check(Array.isArray(value), field);
  return value as unknown[];
}

/**
 * Lee la proyección de la aplicación. Sin `countriesWithoutInvoicing` equivale a una lista
 * vacía. Los campos desconocidos se ignoran.
 *
 * @throws {InvalidCatalogElementError} Si no cumple el contrato o no es la de `repairops`.
 */
export function parseApplication(payload: unknown): CatalogApplicationData {
  const data = record(payload, "application");
  check(data["name"] === APPLICATION_NAME, "name");
  const issuers = record(data["issuerByCountry"], "issuerByCountry");
  for (const [country, issuer] of Object.entries(issuers))
    text(issuer, `issuerByCountry.${country}`);
  return {
    name: APPLICATION_NAME,
    active: flag(data["active"], "active"),
    issuerByCountry: issuers as Record<string, string>,
    countriesWithoutInvoicing: list(
      data["countriesWithoutInvoicing"] ?? [],
      "countriesWithoutInvoicing",
    ).map((country) => matching(country, COUNTRY, "countriesWithoutInvoicing")),
    version: integer(data["version"], 1, "version"),
  };
}

/** Una recarga (`top_up`) tiene mínimo y máximo; el resto, monto fijo. */
function parsePrice(payload: unknown, topUp: boolean, field: string): CatalogPrice {
  const data = record(payload, field);
  const money = (key: string, present: boolean): string | null => {
    if (present) return matching(data[key], MONEY, `${field}.${key}`);
    check(data[key] === null, `${field}.${key}`);
    return null;
  };
  const validFrom = text(data["validFrom"], `${field}.validFrom`);
  check(!Number.isNaN(Date.parse(validFrom)), `${field}.validFrom`);
  return {
    id: text(data["id"], `${field}.id`),
    country: matching(data["country"], COUNTRY, `${field}.country`),
    currency: matching(data["currency"], CURRENCY, `${field}.currency`),
    amount: money("amount", !topUp),
    minAmount: money("minAmount", topUp),
    maxAmount: money("maxAmount", topUp),
    taxCode: text(data["taxCode"], `${field}.taxCode`),
    taxRate: matching(data["taxRate"], MONEY, `${field}.taxRate`),
    unitMeasureCode: text(data["unitMeasureCode"], `${field}.unitMeasureCode`),
    validFrom,
  };
}

/** Los límites que se copian al plan deben ser enteros desde 1; los demás se guardan tal cual. */
function parseLimits(payload: unknown): CatalogItem["limits"] {
  const limits = record(payload, "limits");
  for (const [key, value] of Object.entries(limits)) {
    check(["number", "boolean", "string"].includes(typeof value), `limits.${key}`);
  }
  for (const key of PLAN_LIMIT_KEYS) {
    if (key in limits) integer(limits[key], 1, `limits.${key}`);
  }
  return limits as CatalogItem["limits"];
}

/**
 * Lee un artículo con todos sus precios. Los campos desconocidos se ignoran.
 *
 * @throws {InvalidCatalogElementError} Si no cumple el contrato o es de otra aplicación.
 */
export function parseItem(payload: unknown): CatalogItemData {
  const data = record(payload, "item");
  check(data["application"] === APPLICATION_NAME, "application");
  const kind = CATALOG_ITEM_KINDS.find((candidate) => candidate === data["kind"]);
  if (!kind) throw new InvalidCatalogElementError("kind");
  const period = data["period"];
  check(kind === "plan" ? period === "month" || period === "year" : period === null, "period");
  return {
    itemCode: text(data["itemCode"], "itemCode", 100),
    kind,
    name: text(data["name"], "name"),
    active: flag(data["active"], "active"),
    period: period as CatalogItemData["period"],
    trialDays: integer(data["trialDays"], 0, "trialDays"),
    limits: parseLimits(data["limits"]),
    prices: list(data["prices"], "prices").map((price, index) =>
      parsePrice(price, kind === "top_up", `prices[${index}]`),
    ),
    version: integer(data["version"], 1, "version"),
  };
}
