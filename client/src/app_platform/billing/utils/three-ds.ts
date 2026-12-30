import type { BrowserInfo, PaymentMethod } from "../types/payment-method";

export const THREE_DS_POLL_MS = 2500;
export const THREE_DS_PAGE = "/three-ds/challenge.html";

/** Todo como texto: el procesador de pagos rechaza números. */
export const browserInfo = (): BrowserInfo => ({
  colorDepth: String(window.screen.colorDepth),
  screenHeight: String(window.screen.height),
  screenWidth: String(window.screen.width),
  language: navigator.language,
  userAgent: navigator.userAgent,
  timezone: String(new Date().getTimezoneOffset()),
});

const ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#34;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&amp;": "&",
};

/**
 * El HTML del banco puede llegar con las entidades escapadas. Una sola pasada: decodificar dos
 * veces alteraría un "&amp;lt;" que el banco quiso escribir así.
 */
export const decodeChallengeHtml = (html: string): string =>
  html.includes("<")
    ? html
    : html.replace(/&(?:lt|gt|quot|amp|#34|#39|#x27);/gi, (entity) => ENTITIES[entity.toLowerCase()]);

/** El HTML solo se usa en los pasos que el navegador debe ejecutar. */
export const challengeHtml = (method: PaymentMethod): string | null => {
  const challenge = method.threeDs;
  if (method.status !== "pending_authentication" || !challenge?.html) return null;
  if (challenge.step !== "FINGERPRINT" && challenge.step !== "CHALLENGE") return null;
  return decodeChallengeHtml(challenge.html);
};

export const failureMessage = (reason: string | null): string =>
  reason ?? "No se pudo verificar la tarjeta. Intenta de nuevo o usa otra tarjeta.";
