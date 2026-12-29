export type FiscalCountry = "CO" | "MX";

/** Campos del formulario; cada país usa los suyos. */
export interface FiscalForm {
  personType: "natural" | "legal";
  legalName: string;
  email: string;
  identificationType: string;
  identification: string;
  municipalityCode: string;
  taxRegime: string;
  postalCode: string;
}

export type FiscalErrors = Partial<Record<keyof FiscalForm, string>>;
