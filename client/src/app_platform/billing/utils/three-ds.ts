import type { BrowserInfo, ThreeDsFailure, WompiCardAttempt } from "../types/wompi";

export const THREE_DS_POLL_MS = 2500;
export const THREE_DS_PAGE = "/three-ds/challenge.html";

// Todo como texto: Wompi rechaza números en browser_info.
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

// Wompi manda el HTML con las entidades escapadas. Una sola pasada: decodificar
// dos veces alteraría un "&amp;lt;" que el banco quiso escribir así.
export const decodeChallengeHtml = (html: string): string =>
  html.includes("<")
    ? html
    : html.replace(/&(?:lt|gt|quot|amp|#34|#39|#x27);/gi, (entity) => ENTITIES[entity.toLowerCase()]);

// El HTML solo se usa en los pasos que el navegador debe ejecutar.
export const challengeHtml = (attempt: WompiCardAttempt): string | null => {
  const challenge = attempt.challenge;
  if (attempt.status !== "pending" || !challenge?.html) return null;
  if (challenge.step !== "FINGERPRINT" && challenge.step !== "CHALLENGE") return null;
  return decodeChallengeHtml(challenge.html);
};

const FAILURE_MESSAGES: Record<ThreeDsFailure, string> = {
  declined: "Tu banco rechazó la verificación. Intenta de nuevo o usa otra tarjeta.",
  authentication_error:
    "El banco no pudo completar la verificación. Intenta de nuevo en unos minutos.",
  not_supported: "Esta tarjeta no permite la verificación del banco. Usa otra tarjeta.",
  expired: "Se venció el tiempo para verificar la tarjeta. Intenta de nuevo.",
  superseded: "Empezaste a registrar otra tarjeta y esta verificación se canceló.",
};

export const failureMessage = (reason: ThreeDsFailure | null): string =>
  FAILURE_MESSAGES[reason ?? "declined"];
