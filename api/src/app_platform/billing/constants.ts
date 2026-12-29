// 14 días con tarjeta ya capturada (Checkout) antes del primer cobro real --
// aplica sea que el plan se elija en el registro (no, ya no) o justo después
// (onboarding, ver BillingCommandsService.selectPlan).
export const TRIAL_PERIOD_DAYS = 14;

// Tamaños de paquete extra de mensajes de WhatsApp (one-time, no acumulable).
// Un solo lugar que los conoce: el controller valida el :size y el servicio
// lista los precios contra esta misma lista.
export const WHATSAPP_PACKAGE_SIZES = [500, 1000, 2500] as const;

export type WhatsappPackageSize = (typeof WHATSAPP_PACKAGE_SIZES)[number];

// Ciclo de cobro propio de Wompi (Wompi no tiene suscripciones). Días desde
// el fin del periodo en que se intenta el cobro automático: el primero el
// mismo día, después reintentos. Pasado el periodo de gracia sin pago, la
// suscripción se cancela y el taller solo puede reactivarla pagando.
export const WOMPI_AUTO_CHARGE_RETRY_DAYS = [0, 1, 3, 5] as const;
export const WOMPI_GRACE_PERIOD_DAYS = 7;
// Un cobro automático sin respuesta final en este tiempo se reconcilia
// consultando a Wompi por su referencia, nunca se asume rechazado.
export const WOMPI_PENDING_RECONCILE_MINUTES = 15;
// Vida mínima de un enlace de Web Checkout.
export const WOMPI_CHECKOUT_TTL_DAYS = 1;
// Tope recomendado por Wompi para completar el desafío 3DS.
export const WOMPI_THREE_DS_TIMEOUT_MINUTES = 5;
