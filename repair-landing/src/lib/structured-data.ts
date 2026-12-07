import { SITE_URL, SIGN_UP_URL } from "./config";
import type { FaqEntry, PricingPlan } from "./types";

export const buildOrganizationJsonLd = (): Record<string, unknown> => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Innoval Tech SAS",
  url: SITE_URL,
  logo: `${SITE_URL}/images/logo-kaltrafix.jpg`,
  brand: {
    "@type": "Brand",
    name: "RepairOps by KaltraFix",
  },
});

export const buildSoftwareApplicationJsonLd = (plans: PricingPlan[]): Record<string, unknown> => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "RepairOps by KaltraFix",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  url: SITE_URL,
  description:
    "Sistema para talleres de reparación: notas de servicio, cotizaciones, inventario, caja y WhatsApp Business oficial.",
  offers: plans.map((plan) => ({
    "@type": "Offer",
    name: plan.name,
    price: plan.monthlyPrice.toFixed(2),
    priceCurrency: plan.currency,
    priceSpecification: {
      "@type": "UnitPriceSpecification",
      price: plan.monthlyPrice.toFixed(2),
      priceCurrency: plan.currency,
      unitCode: "MON",
      valueAddedTaxIncluded: false,
    },
    url: SIGN_UP_URL,
  })),
});

export const buildFaqJsonLd = (entries: FaqEntry[]): Record<string, unknown> => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: entries.map((entry) => ({
    "@type": "Question",
    name: entry.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: entry.answer,
    },
  })),
});
