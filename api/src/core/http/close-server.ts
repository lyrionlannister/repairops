import type { Server } from "node:http";

/**
 * Deja de aceptar conexiones y espera las peticiones en curso. Vencido `timeoutMs` corta las
 * conexiones HTTP que sigan abiertas y resuelve: un socket que ya cambió de protocolo no
 * retiene el apagado.
 */
export function closeServer(server: Server, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      server.closeAllConnections();
      resolve();
    }, timeoutMs);
    server.close(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
