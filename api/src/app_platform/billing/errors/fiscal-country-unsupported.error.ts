import { BusinessError } from "../../../core/http/business-error.js";

/**
 * El país del taller no tiene reglas de datos fiscales (solo Colombia y México). Responde 422
 * `FISCAL_COUNTRY_UNSUPPORTED`.
 */
export class FiscalCountryUnsupportedError extends BusinessError {
  constructor() {
    super(
      "Todavía no se pueden registrar datos fiscales en el país del taller.",
      422,
      "FISCAL_COUNTRY_UNSUPPORTED",
    );
    this.name = "FiscalCountryUnsupportedError";
  }
}
