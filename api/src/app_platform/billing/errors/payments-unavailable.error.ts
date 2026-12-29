import { BusinessError } from "../../../core/http/business-error.js";

/** El servicio de pagos no respondió o falló. Responde 503 `PAYMENTS_UNAVAILABLE`. */
export class PaymentsUnavailableError extends BusinessError {
  /**
   * @param cause Fallo de red o de tiempo sin respuesta. No llega al usuario. Un fallo al leer
   * el cuerpo no se adjunta: su mensaje puede citarlo y el registro escribe las causas.
   */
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
