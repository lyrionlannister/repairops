import { BusinessError } from "../../../core/http/business-error.js";
import { logger } from "../../../core/logging/logger.js";
import { BillingUnavailableError } from "../errors/billing-unavailable.error.js";
import { PaymentsApiError } from "../errors/payments-api.error.js";

const FORWARDED_STATUSES = new Set([404, 409, 429]);

/**
 * Ejecuta una llamada a pagos y traduce su rechazo. 401 y 403 significan que la clave del
 * servidor no sirve: responden 503 `BILLING_UNAVAILABLE`. Otro 4xx conserva el `code` de
 * pagos con un mensaje propio; su texto nunca llega al usuario.
 *
 * @throws {BillingUnavailableError}
 * @throws {BusinessError}
 */
export async function callPayments<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof PaymentsApiError)) throw error;
    if (error.status === 401 || error.status === 403) {
      logger.error("[cobro] Pagos rechazó la clave del servidor", {
        status: error.status,
        code: error.code,
      });
      throw new BillingUnavailableError();
    }
    throw new BusinessError(
      "El servicio de pagos no aceptó la operación. Revisa los datos e intenta de nuevo.",
      FORWARDED_STATUSES.has(error.status) ? error.status : 422,
      error.code,
    );
  }
}
