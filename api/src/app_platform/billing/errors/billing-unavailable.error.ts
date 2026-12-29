import { BusinessError } from "../../../core/http/business-error.js";

/** El cobro no puede operar porque aún no hay copia del catálogo. Responde 503 `BILLING_UNAVAILABLE`. */
export class BillingUnavailableError extends BusinessError {
  constructor() {
    super(
      "El cobro no está disponible en este momento. Intenta más tarde.",
      503,
      "BILLING_UNAVAILABLE",
    );
    this.name = "BillingUnavailableError";
  }
}
