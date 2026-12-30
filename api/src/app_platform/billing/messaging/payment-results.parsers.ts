import { toMoney } from "../../../core/common/utils/money.js";
import {
  BILLING_CHARGE_TYPES,
  type BillingChargeLine,
  type BillingChargeStatus,
  type BillingChargeType,
} from "../entities/billing-charge.entity.js";
import type { PlanKey } from "../entities/plan.entity.js";
import type { SubscriptionStatus } from "../entities/subscription.entity.js";

/**
 * Campo de un resultado de pagos o de facturación que no cumple el contrato. Nombra el campo,
 * nunca su valor.
 */
export class InvalidResultError extends Error {
  constructor(readonly field: string) {
    super(`Resultado inválido: ${field}`);
    this.name = "InvalidResultError";
  }
}

export type ChargeResultType =
  "charge.approved" | "charge.failed" | "charge.expired" | "charge.payment_required";

export interface ChargeResult {
  type: ChargeResultType;
  occurredAt: Date;
  chargeId: string;
  customerId: string;
  chargeType: BillingChargeType;
  itemCode: string;
  quantity: number;
  status: BillingChargeStatus;
  amount: string;
  currency: string;
  taxRate: string;
  lines: BillingChargeLine[];
  periodStartsAt: Date | null;
  periodEndsAt: Date | null;
  checkoutUrl: string | null;
  expiresAt: Date | null;
  /** Motivo de un cobro que no se aprobó, recortado a 500 caracteres. */
  failureReason: string | null;
}

export interface SubscriptionStatusResult {
  customerId: string;
  subscriptionId: string;
  planKey: PlanKey;
  billingInterval: "month" | "year";
  status: SubscriptionStatus;
  /** Canceló por vencimiento: pagos la informa `expired`. */
  expired: boolean;
  periodEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
}

export type RegisteredResult =
  | { requestId: string; resourceType: "customer"; customerId: string; tenantPublicId: string }
  | {
      requestId: string;
      resourceType: "subscription";
      customerId: string;
      subscriptionId: string;
      /** `<plan>-<intervalo>` que pagos aplica en la próxima renovación. */
      pendingPlanCode: string | null;
    }
  | { requestId: string; resourceType: "charge" };

export interface InvalidRequestResult {
  /** Nulo si el servicio no pudo leer el identificador de la solicitud. */
  requestId: string | null;
  code: string;
}

type Json = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const RATE = /^\d{1,3}(\.\d{1,2})?$/;
const CURRENCY = /^[A-Z]{3}$/;
const CODE = /^[A-Z_]{1,64}$/;
const POSITIVE_INTEGER = /^[1-9]\d{0,8}(\.0+)?$/;
const MAX_QUANTITY = 1000;
const PLAN_CODE = /^(basico|crecimiento|cadena)-(month|year)$/;

const SUBSCRIPTION_STATUS = new Map<string, SubscriptionStatus>([
  ["trial", "trialing"],
  ["active", "active"],
  ["in_grace", "past_due"],
  ["expired", "canceled"],
  ["canceled", "canceled"],
]);

function record(value: unknown, field: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new InvalidResultError(field);
  }
  return value as Json;
}

export function text(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== "string" || !value || value.length > maxLength) {
    throw new InvalidResultError(field);
  }
  return value;
}

export function matching(value: unknown, pattern: RegExp, field: string): string {
  if (typeof value !== "string" || !pattern.test(value)) throw new InvalidResultError(field);
  return value;
}

function flag(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") throw new InvalidResultError(field);
  return value;
}

export function instant(value: unknown, field: string): Date {
  const date = new Date(text(value, field));
  if (Number.isNaN(date.getTime())) throw new InvalidResultError(field);
  return date;
}

/** Ausente y `null` son lo mismo. */
export function optional<T>(value: unknown, read: (present: unknown) => T): T | null {
  return value === null || value === undefined ? null : read(value);
}

function parseLine(payload: unknown, field: string): BillingChargeLine {
  const line = record(payload, field);
  const nullable = (key: string): string | null =>
    optional(line[key], (value) => text(value, `${field}.${key}`, 50));
  return {
    itemCode: text(line["itemCode"], `${field}.itemCode`, 100),
    description: text(line["description"], `${field}.description`, 500),
    quantity: text(line["quantity"], `${field}.quantity`, 30),
    unitPrice: matching(line["unitPrice"], MONEY, `${field}.unitPrice`),
    taxCode: nullable("taxCode"),
    taxRate: matching(line["taxRate"], RATE, `${field}.taxRate`),
    unitMeasureCode: nullable("unitMeasureCode"),
    totalIncludesTax: flag(line["totalIncludesTax"], `${field}.totalIncludesTax`),
  };
}

/** El tipo del evento decide el estado; `status` solo precisa por qué falló un cobro. */
function chargeStatus(type: ChargeResultType, status: unknown): BillingChargeStatus {
  if (type === "charge.approved") return "approved";
  if (type === "charge.expired") return "expired";
  if (type === "charge.payment_required") return "pending";
  return status === "error" || status === "voided" ? status : "declined";
}

function quantityOf(value: string): number {
  const quantity = Number(matching(value, POSITIVE_INTEGER, "lines[0].quantity"));
  if (quantity > MAX_QUANTITY) throw new InvalidResultError("lines[0].quantity");
  return quantity;
}

/**
 * La cantidad del cobro es la de su primera línea, un entero de 1 a 1000. Un cobro por pagar
 * debe traer su enlace.
 *
 * @throws {InvalidResultError}
 */
export function parseCharge(type: ChargeResultType, occurredAt: string, data: Json): ChargeResult {
  const lines = Array.isArray(data["lines"]) ? data["lines"] : [];
  if (lines.length === 0) throw new InvalidResultError("lines");
  const parsed = lines.map((line, index) => parseLine(line, `lines[${index}]`));
  const chargeType = BILLING_CHARGE_TYPES.find((candidate) => candidate === data["chargeType"]);
  if (!chargeType) throw new InvalidResultError("chargeType");
  const checkoutUrl = optional(data["checkoutUrl"], (value) => text(value, "checkoutUrl", 2048));
  if (type === "charge.payment_required" && !checkoutUrl) {
    throw new InvalidResultError("checkoutUrl");
  }
  const date = (key: string): Date | null => optional(data[key], (value) => instant(value, key));
  return {
    type,
    occurredAt: instant(occurredAt, "occurredAt"),
    chargeId: matching(data["chargeId"], UUID, "chargeId"),
    customerId: matching(data["customerId"], UUID, "customerId"),
    chargeType,
    itemCode: text(data["itemCode"], "itemCode", 100),
    quantity: quantityOf(parsed[0].quantity),
    status: chargeStatus(type, data["status"]),
    amount: toMoney(matching(data["amount"], MONEY, "amount")),
    currency: matching(data["currency"], CURRENCY, "currency"),
    taxRate: matching(data["taxRate"], RATE, "taxRate"),
    lines: parsed,
    periodStartsAt: date("periodStartsAt"),
    periodEndsAt: date("periodEndsAt"),
    checkoutUrl,
    expiresAt: date("expiresAt"),
    failureReason: typeof data["error"] === "string" ? data["error"].slice(0, 500) || null : null,
  };
}

/**
 * Traduce el estado de pagos y separa `planCode` en plan e intervalo.
 *
 * @throws {InvalidResultError}
 */
export function parseSubscriptionStatus(data: Json): SubscriptionStatusResult {
  const [planKey, interval] = matching(data["planCode"], PLAN_CODE, "planCode").split("-");
  const status = SUBSCRIPTION_STATUS.get(text(data["status"], "status"));
  if (!status) throw new InvalidResultError("status");
  return {
    customerId: matching(data["customerId"], UUID, "customerId"),
    subscriptionId: matching(data["subscriptionId"], UUID, "subscriptionId"),
    planKey: planKey as PlanKey,
    billingInterval: interval as "month" | "year",
    status,
    expired: data["status"] === "expired",
    periodEndsAt: optional(data["periodEndsAt"], (value) => instant(value, "periodEndsAt")),
    cancelAtPeriodEnd: flag(data["cancelAtPeriodEnd"], "cancelAtPeriodEnd"),
  };
}

/** @throws {InvalidResultError} */
export function parseRegistered(data: Json): RegisteredResult {
  const requestId = matching(data["requestId"], UUID, "requestId");
  const resource = record(data["resource"], "resource");
  const resourceType = data["resourceType"];
  if (resourceType === "charge") return { requestId, resourceType };
  const id = matching(resource["id"], UUID, "resource.id");
  if (resourceType === "customer") {
    const references = record(resource["references"], "resource.references");
    return {
      requestId,
      resourceType,
      customerId: id,
      tenantPublicId: matching(references["repairops"], UUID, "resource.references.repairops"),
    };
  }
  if (resourceType !== "subscription") throw new InvalidResultError("resourceType");
  return {
    requestId,
    resourceType,
    subscriptionId: id,
    customerId: matching(resource["customerId"], UUID, "resource.customerId"),
    pendingPlanCode: optional(resource["pendingChange"], (value) =>
      matching(
        record(value, "resource.pendingChange")["planCode"],
        PLAN_CODE,
        "resource.pendingChange.planCode",
      ),
    ),
  };
}

/** @throws {InvalidResultError} */
export function parseInvalidRequest(data: Json): InvalidRequestResult {
  return {
    requestId: optional(data["requestId"], (value) => matching(value, UUID, "requestId")),
    code: matching(data["code"], CODE, "code"),
  };
}
