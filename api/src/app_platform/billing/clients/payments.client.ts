import { singleton } from "tsyringe";
import { billingEnv } from "../../../core/config/env.js";
import { logger } from "../../../core/logging/logger.js";
import { PaymentsApiError } from "../errors/payments-api.error.js";
import { PaymentsUnavailableError } from "../errors/payments-unavailable.error.js";
import type {
  ChargeView,
  PaymentMethodPreparation,
  PaymentMethodView,
  SubscriptionView,
} from "./payments.types.js";

const TIMEOUT_MS = 10_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Los ids pueden venir del navegador: solo un UUID entra en la ruta. */
function segment(id: string): string {
  if (!UUID.test(id)) throw new PaymentsApiError(400, "INVALID_ID");
  return id;
}

/** @throws {PaymentsUnavailableError} Si la respuesta no trae la lista esperada. */
function list<T>(value: unknown): T[] {
  if (!Array.isArray(value)) throw new PaymentsUnavailableError();
  return value as T[];
}

/** Nombre y código de un fallo, sin su mensaje, que puede repetir datos de la respuesta. */
function describeFailure(error: unknown): { error?: string; causeCode?: string } {
  const { name, cause } = (error ?? {}) as { name?: unknown; cause?: { code?: unknown } };
  const code = cause?.code;
  return {
    error: typeof name === "string" ? name : undefined,
    causeCode: typeof code === "string" ? code : undefined,
  };
}

/**
 * Llamadas HTTP a pagos para lo que el navegador necesita en el momento:
 * registrar un método y consultar. Las órdenes viajan por RabbitMQ.
 *
 * Cada llamada autentica con `X-Api-Key`, espera 10 s como máximo y no sigue
 * redirecciones, para no enviar la clave a otro origen. El registro lleva solo
 * ruta, estado, `code`, `requestId` y, si la llamada lanza, el nombre y el código del
 * error: nunca su mensaje, la clave ni el cuerpo.
 *
 * @throws {PaymentsApiError} Si pagos responde 4xx o un id no es UUID.
 * @throws {PaymentsUnavailableError} Si falla la red, pasan 10 s, pagos responde
 * otro estado que no es 2xx ni 4xx, o el cuerpo no se entiende.
 */
@singleton()
export class PaymentsClient {
  /** @param returnUrl Adonde vuelve el cliente desde una página de pago alojada. */
  async preparePaymentMethod(
    customerId: string,
    returnUrl?: string,
  ): Promise<PaymentMethodPreparation> {
    return this.request("POST", `/v1/customers/${segment(customerId)}/payment-method/prepare`, {
      returnUrl,
    });
  }

  /** @param data Campos de la pasarela ya tokenizados. Nunca el número de la tarjeta. */
  async registerPaymentMethod(
    customerId: string,
    data: Record<string, unknown>,
  ): Promise<PaymentMethodView> {
    return this.request("POST", `/v1/customers/${segment(customerId)}/payment-method`, { data });
  }

  async refreshPaymentMethod(customerId: string, methodId: string): Promise<PaymentMethodView> {
    return this.request(
      "POST",
      `/v1/customers/${segment(customerId)}/payment-method/${segment(methodId)}/refresh`,
    );
  }

  async listPaymentMethods(customerId: string): Promise<PaymentMethodView[]> {
    const body = await this.request<{ paymentMethods?: unknown }>(
      "GET",
      `/v1/customers/${segment(customerId)}/payment-methods`,
    );
    return list(body.paymentMethods);
  }

  async getSubscription(subscriptionId: string): Promise<SubscriptionView> {
    return this.request("GET", `/v1/subscriptions/${segment(subscriptionId)}`);
  }

  /** Cobros del más nuevo al más viejo. Pagos admite `limit` de 1 a 100 y `offset` de 0 a 10000. */
  async listCharges(customerId: string, limit: number, offset: number): Promise<ChargeView[]> {
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    const body = await this.request<{ charges?: unknown }>(
      "GET",
      `/v1/customers/${segment(customerId)}/charges?${query}`,
    );
    return list(body.charges);
  }

  private async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const { paymentsApiUrl, paymentsApiKey } = billingEnv();
    let status: number | undefined;
    let ok = false;
    let reply: unknown;
    let failure: unknown;
    try {
      const response = await fetch(`${paymentsApiUrl.replace(/\/+$/, "")}${path}`, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          Accept: "application/json",
          "X-Api-Key": paymentsApiKey,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      ({ status, ok } = response);
      reply = await response.json();
    } catch (error) {
      failure = error;
    }

    const answer = typeof reply === "object" && reply !== null && !Array.isArray(reply) ? reply : undefined;
    if (ok && answer) return answer as T;

    const { code, message, requestId } = (answer ?? {}) as Record<string, unknown>;
    const detail = {
      path,
      status,
      code: typeof code === "string" ? code : "UNKNOWN",
      paymentsRequestId: typeof requestId === "string" ? requestId : undefined,
      ...describeFailure(failure),
    };
    if (status !== undefined && status >= 400 && status < 500) {
      logger.warn("[pagos] Petición rechazada", detail);
      throw new PaymentsApiError(status, detail.code, typeof message === "string" ? message : undefined);
    }
    logger.error("[pagos] Servicio no disponible", detail);
    throw new PaymentsUnavailableError(status === undefined ? failure : undefined);
  }
}
