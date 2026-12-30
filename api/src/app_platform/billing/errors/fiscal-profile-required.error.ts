import { BusinessError } from "../../../core/http/business-error.js";

/** Falta el perfil fiscal del taller para cobrar o facturar. Responde 422 `FISCAL_PROFILE_REQUIRED`. */
export class FiscalProfileRequiredError extends BusinessError {
  constructor() {
    super("Completa los datos fiscales del taller antes de pagar.", 422, "FISCAL_PROFILE_REQUIRED");
    this.name = "FiscalProfileRequiredError";
  }
}
