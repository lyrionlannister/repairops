import { useEffect, useRef } from "react";
import { useTheme } from "../../../core/common/hooks/use-theme";
import type { TurnstileWidgetProps } from "../props/turnstile-widget-props";
import { TURNSTILE_SITE_KEY } from "../utils/turnstile";

// Captcha Turnstile (OWASP M7) con el script oficial de Cloudflare, sin
// dependencia nueva. Solo existe si el build trae VITE_TURNSTILE_SITE_KEY
// (la secret key pareja vive en la API como TURNSTILE_SECRET_KEY y es quien
// verifica el token contra siteverify). Sin site key no se renderiza nada
// ni se carga el script: en desarrollo el registro/login van sin captcha, y
// en producción sin claves la API cae a registro por invitación.
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme: "light" | "dark";
      language: string;
      action: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

// Una sola carga del script aunque login y registro monten el widget.
let scriptPromise: Promise<TurnstileApi> | null = null;
const loadTurnstile = (): Promise<TurnstileApi> => {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile no cargó"));
    script.onerror = () => reject(new Error("Turnstile no cargó"));
    document.head.appendChild(script);
  });
  return scriptPromise;
};

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({ action, onTokenChange }) => {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  // El callback del padre puede cambiar entre renders; el widget se monta
  // una vez por tema/acción y siempre llama a la versión vigente.
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;

  useEffect(() => {
    const siteKey = TURNSTILE_SITE_KEY;
    if (!siteKey || !containerRef.current) return;
    let widgetId: string | undefined;
    let cancelled = false;

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetId = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme,
          language: "es",
          action,
          callback: (token) => onTokenChangeRef.current(token),
          "expired-callback": () => onTokenChangeRef.current(null),
          "error-callback": () => onTokenChangeRef.current(null),
        });
      })
      .catch(() => onTokenChangeRef.current(null));

    return () => {
      cancelled = true;
      onTokenChangeRef.current(null);
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [action, theme]);

  if (!TURNSTILE_SITE_KEY) return null;
  return <div ref={containerRef} className="flex justify-center" />;
};
