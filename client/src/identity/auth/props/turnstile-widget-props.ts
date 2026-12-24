export interface TurnstileWidgetProps {
  // Acción que Cloudflare registra para el token ("login" | "register").
  action: string;
  // Token vigente del widget, o null si aún no resolvió / expiró / falló.
  // El token es de un solo uso: tras un intento fallido el formulario
  // remonta el widget (key) para pedir uno nuevo.
  onTokenChange: (token: string | null) => void;
}
