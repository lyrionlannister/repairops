export const TENANT_COUNTRIES = ["MX", "CO"] as const;
export type TenantCountry = (typeof TENANT_COUNTRIES)[number];

export const BILLING_PROVIDERS = ["stripe", "wompi"] as const;
export type BillingProvider = (typeof BILLING_PROVIDERS)[number];

export const BILLING_CURRENCIES = ["MXN", "COP"] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

export interface TenantRegion {
  country: TenantCountry;
  billingProvider: BillingProvider;
  currency: BillingCurrency;
}

const REGIONS: Record<TenantCountry, TenantRegion> = {
  MX: { country: "MX", billingProvider: "stripe", currency: "MXN" },
  CO: { country: "CO", billingProvider: "wompi", currency: "COP" },
};

export function regionForCountry(country: TenantCountry): TenantRegion {
  return REGIONS[country];
}

// Regla aprobada 2026-12-08: host `.mx` (subdominios incluidos) es México,
// cualquier otro host es Colombia. Se evalúa solo al registrar; el resultado
// queda fijo en el tenant aunque después cambie de dominio.
export function countryForHost(host: string | undefined): TenantCountry {
  const hostname = (host ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  return hostname.endsWith(".mx") ? "MX" : "CO";
}

export function resolveRegistrationRegion(host: string | undefined): TenantRegion {
  return regionForCountry(countryForHost(host));
}
