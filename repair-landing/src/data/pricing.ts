import type { PricingPlan } from "../lib/types";
import { COUNTRY } from "../lib/config";

// Precios sin IVA. El anual equivale a 10 meses (2 meses gratis),
// igual que en el alta de la aplicación.
const base = [
  { key: "basico", name: "Básico", highlighted: false, maxUsers: 5, maxBranches: 1, whatsappMonthlyQuota: 300 },
  { key: "crecimiento", name: "Crecimiento", highlighted: true, maxUsers: 10, maxBranches: 3, whatsappMonthlyQuota: 1000 },
  { key: "cadena", name: "Cadena", highlighted: false, maxUsers: 20, maxBranches: 5, whatsappMonthlyQuota: 3000 },
] as const;

const monthlyByCountry = {
  MX: { basico: 249, crecimiento: 449, cadena: 799 },
  CO: { basico: 44900, crecimiento: 79900, cadena: 139900 },
} as const;

export const pricingPlans: PricingPlan[] = base.map((plan) => {
  const monthlyPrice = monthlyByCountry[COUNTRY][plan.key];
  return {
    ...plan,
    monthlyPrice,
    yearlyPrice: monthlyPrice * 10,
    currency: COUNTRY === "CO" ? "COP" : "MXN",
    features: [
      `${plan.maxUsers} usuarios y ${plan.maxBranches} ${plan.maxBranches === 1 ? "sucursal" : "sucursales"}`,
      "Notas de servicio ilimitadas",
      "Cotizaciones, inventario y caja",
      `${plan.whatsappMonthlyQuota.toLocaleString("es")} mensajes de WhatsApp al mes`,
      "Roles y permisos por puesto",
    ],
  };
});

// Precios de extras sin IVA; null = aun no definidos para ese pais.
export const extraPrices = {
  MX: { user: 59, branch: 199 },
  CO: null,
} as const;
