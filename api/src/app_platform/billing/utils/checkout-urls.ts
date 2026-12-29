import { colombiaClientUrl, resolveClientUrl } from "../../../core/config/client-url.js";

// El Checkout se dispara desde las pasarelas, al elegir plan (onboarding ya
// logueado), nunca desde el registro -- al volver, la app ya resuelve sola a
// dónde ir según subscriptionStatus (ver use-auth-guard.ts). Un cancel vuelve
// al picker de planes, no a una página muerta de "sign-up".
export function signupCheckoutUrls(requestHost?: string): {
  successUrl: string;
  cancelUrl: string;
} {
  const base = resolveClientUrl(requestHost);
  return {
    successUrl: `${base}/home?trial=started`,
    cancelUrl: `${base}/identity/onboarding/plan`,
  };
}

export function whatsappPackageCheckoutUrls(requestHost?: string): {
  successUrl: string;
  cancelUrl: string;
} {
  const base = resolveClientUrl(requestHost);
  return {
    successUrl: `${base}/messaging/whatsapp?paquete=comprado`,
    cancelUrl: `${base}/messaging/whatsapp?paquete=cancelado`,
  };
}

// Al salir del portal del cliente (cancelar plan, cambiar método de pago)
// Stripe vuelve al inicio de la app, que ya resuelve sola a dónde ir según
// subscriptionStatus (ver use-auth-guard.ts).
export function portalReturnUrl(requestHost?: string): string {
  return `${resolveClientUrl(requestHost)}/home`;
}

export function wompiTrialStartedUrl(): string {
  return `${colombiaClientUrl()}/platform/subscription?trial=started`;
}

export function wompiPlanScheduledUrl(): string {
  return `${colombiaClientUrl()}/platform/subscription?plan=scheduled`;
}

export function wompiPaymentReturnUrl(): string {
  return `${colombiaClientUrl()}/platform/subscription?payment=processing`;
}
