/** Sobre de un mensaje recibido de pagos, facturación o el catálogo. */
export interface InboundMessage {
  /** Versión mayor del sobre; 0 si no la trae. Solo se atiende la 1. */
  version: number;
  /** `id` del sobre: estable entre entregas repetidas del mismo mensaje. */
  messageId: string;
  type: string;
  occurredAt: string;
  data: Record<string, unknown>;
}

/**
 * Atiende un mensaje. Puede recibirlo más de una vez y en desorden; si lanza, el mensaje
 * vuelve a la cola.
 */
export type InboundHandler = (message: InboundMessage) => Promise<void>;
