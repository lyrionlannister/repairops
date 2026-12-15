// Pais de la landing, definido en build: PUBLIC_COUNTRY=CO o MX (defecto MX).
// Cada dominio se construye por separado: repairops.com.co y repairops.com.mx.
export type Country = "CO" | "MX";

export const COUNTRY: Country =
  import.meta.env.PUBLIC_COUNTRY === "CO" ? "CO" : "MX";

const SITES: Record<Country, { site: string; app: string; currency: string; locale: string }> = {
  CO: {
    site: "https://repairops.com.co",
    app: "https://app.repairops.com.co",
    currency: "COP",
    locale: "es-CO",
  },
  MX: {
    site: "https://repairops.com.mx",
    app: "https://app.repairops.com.mx",
    currency: "MXN",
    locale: "es-MX",
  },
};

export const SITE_URL = import.meta.env.PUBLIC_SITE_URL ?? SITES[COUNTRY].site;
export const APP_URL = import.meta.env.PUBLIC_APP_URL ?? SITES[COUNTRY].app;
export const CURRENCY = SITES[COUNTRY].currency;
export const LOCALE = SITES[COUNTRY].locale;

export const SIGN_UP_URL = `${APP_URL}/identity/sign-up`;
export const SIGN_IN_URL = `${APP_URL}/identity/sign-in`;

// Monto de ejemplo de las maquetas, acorde al pais.
export const MOCK_TOTAL = COUNTRY === "CO" ? "$320.000" : "$1,450.00";
