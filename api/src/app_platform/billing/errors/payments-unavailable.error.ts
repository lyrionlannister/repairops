import { BusinessError } from "../../../core/http/business-error.js";

/** El servicio de pagos no respondió o falló. Responde 503 `PAYMENTS_UNAVAILABLE`. */
export class PaymentsUnavailableError extends BusinessError {
  /** @param cause Fallo de la llamada, si lo hubo. No llega al usuario. */
  constructor(cause?: unknown) {
    super(
      "El servicio de pagos no está disponible en este momento. Intenta más tarde.",
      503,
      "PAYMENTS_UNAVAILABLE",
    );
    this.name = "PaymentsUnavailableError";
    this.cause = cause;
  }
}
