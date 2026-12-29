import type { BillingCurrency } from "@common/types/billing-currency";
import type { FiscalCountry, FiscalErrors, FiscalForm } from "../types/fiscal-profile";

export const emptyFiscalForm: FiscalForm = {
  personType: "natural",
  legalName: "",
  email: "",
  identificationType: "",
  identification: "",
  municipalityCode: "",
  taxRegime: "",
  postalCode: "",
};

export const PERSON_TYPE_OPTIONS = [
  { value: "natural", label: "Persona natural (física)" },
  { value: "legal", label: "Persona jurídica (moral)" },
];

/** Códigos DIAN de tipo de documento. */
export const CO_IDENTIFICATION_OPTIONS = [
  { value: "13", label: "Cédula de ciudadanía" },
  { value: "22", label: "Cédula de extranjería" },
  { value: "31", label: "NIT" },
  { value: "41", label: "Pasaporte" },
  { value: "42", label: "Documento de identificación extranjero" },
  { value: "47", label: "Permiso especial de permanencia" },
  { value: "48", label: "Permiso de protección temporal" },
  { value: "50", label: "NIT de otro país" },
  { value: "91", label: "NUIP" },
];

export const fiscalCountryOf = (currency: BillingCurrency): FiscalCountry =>
  currency === "MXN" ? "MX" : "CO";

/** Lo que se envía: los campos comunes y solo los del país. */
export const fiscalPayload = (country: FiscalCountry, form: FiscalForm) => {
  const common = {
    personType: form.personType,
    legalName: form.legalName.trim(),
    email: form.email.trim(),
  };
  if (country === "CO") {
    return {
      ...common,
      identificationType: form.identificationType,
      identification: form.identification.trim(),
      municipalityCode: form.municipalityCode.trim(),
    };
  }
  return {
    ...common,
    identification: form.identification.trim().toUpperCase(),
    taxRegime: form.taxRegime.trim(),
    postalCode: form.postalCode.trim(),
  };
};

const RULES: Record<FiscalCountry, Array<[keyof FiscalForm, RegExp, string]>> = {
  CO: [
    ["identificationType", /^\d{2}$/, "Elige el tipo de documento"],
    ["identification", /^[0-9A-Za-z-]{5,20}$/, "Escribe de 5 a 20 letras, números o guiones"],
    ["municipalityCode", /^\d{5}$/, "El código de municipio tiene 5 dígitos"],
  ],
  MX: [
    ["identification", /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/, "RFC inválido"],
    ["taxRegime", /^\d{3}$/, "El régimen fiscal tiene 3 dígitos"],
    ["postalCode", /^\d{5}$/, "El código postal tiene 5 dígitos"],
  ],
};

export const validateFiscalForm = (country: FiscalCountry, form: FiscalForm): FiscalErrors => {
  const values = fiscalPayload(country, form) as Record<string, string>;
  const errors: FiscalErrors = {};
  if (values.legalName.length < 2 || values.legalName.length > 200)
    errors.legalName = "Escribe entre 2 y 200 caracteres";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = "Correo inválido";
  for (const [field, pattern, message] of RULES[country])
    if (!pattern.test(values[field])) errors[field] = message;
  return errors;
};
