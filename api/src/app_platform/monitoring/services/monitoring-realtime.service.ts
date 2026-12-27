import { logger } from "../../../core/logging/logger.js";
import type { Server as HttpServer, IncomingMessage } from "node:http";
import { singleton } from "tsyringe";
import { WebSocket, WebSocketServer } from "ws";
import { optionalEnvNumber } from "../../../core/config/env.js";
import {
  authenticateSocket,
  isAllowedSocketOrigin,
  loadSocketActor,
  type SocketActor,
} from "../../../core/realtime/socket-auth.js";
import { SystemMonitoringService } from "./system-monitoring.service.js";

const WS_PATH = "/ws/monitoring";
const READ_PERMISSION = "platform.monitoring.read";
const DEFAULT_PUSH_INTERVAL_MS = 5_000;
// Quitarle el flag de plataforma a alguien debe cortarle el stream sin esperar a que cierre la página.
const ACCESS_RECHECK_MS = 60_000;

interface Subscriber {
  ws: WebSocket;
  actor: SocketActor;
  checkedAt: number;
}

// Empuja la foto del sistema solo mientras haya un admin de plataforma con la página
// abierta: sin suscriptores no hay intervalo ni consultas. Cada instancia de la API
// atiende a sus propios sockets con sus propias métricas; GET /platform/monitoring/system
// sigue siendo la vía de respaldo si el socket no conecta.
@singleton()
export class MonitoringRealtimeService {
  private readonly subscribers = new Set<Subscriber>();
  private timer: NodeJS.Timeout | null = null;
  private inFlight = false;

  constructor(private systemMonitoring: SystemMonitoringService) {}

  attach(server: HttpServer, allowedOrigins: readonly string[]): void {
    const wss = new WebSocketServer({ noServer: true });

    server.on("upgrade", (req, socket, head) => {
      if (req.url !== WS_PATH) return;
      if (!isAllowedSocketOrigin(req.headers.origin, req.headers.host, allowedOrigins)) {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    });

    wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws, req).catch((error) => {
        logger.error("Error autenticando socket de monitoreo", error);
        ws.close(1011, "Error interno");
      });
    });
  }

  private async handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    const actor = await authenticateSocket(req);
    if (!actor) {
      ws.close(4401, "No autenticado");
      return;
    }
    if (!actor.permissions.has(READ_PERMISSION)) {
      ws.close(4403, "Sin permiso");
      return;
    }
    const subscriber: Subscriber = { ws, actor, checkedAt: Date.now() };
    this.subscribers.add(subscriber);
    ws.on("close", () => this.unsubscribe(subscriber));
    ws.on("error", () => this.unsubscribe(subscriber));
    this.start();
    void this.tick();
  }

  private unsubscribe(subscriber: Subscriber): void {
    this.subscribers.delete(subscriber);
    if (this.subscribers.size === 0) this.stop();
  }

  private start(): void {
    if (this.timer) return;
    const interval = optionalEnvNumber("MONITORING_PUSH_INTERVAL_MS", DEFAULT_PUSH_INTERVAL_MS);
    this.timer = setInterval(() => void this.tick(), interval);
  }

  private stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private async tick(): Promise<void> {
    if (this.inFlight || this.subscribers.size === 0) return;
    this.inFlight = true;
    try {
      await this.recheckAccess();
      if (this.subscribers.size === 0) return;
      const report = await this.systemMonitoring.report();
      const payload = JSON.stringify({ type: "monitoring:snapshot", report });
      for (const { ws } of this.subscribers) {
        if (ws.readyState === WebSocket.OPEN) ws.send(payload);
      }
    } catch (error) {
      logger.error("Error generando la foto de monitoreo", error);
    } finally {
      this.inFlight = false;
    }
  }

  private async recheckAccess(): Promise<void> {
    const now = Date.now();
    await Promise.all(
      [...this.subscribers]
        .filter((subscriber) => now - subscriber.checkedAt >= ACCESS_RECHECK_MS)
        .map(async (subscriber) => {
          const actor = await loadSocketActor(
            subscriber.actor.tenantPublicId,
            subscriber.actor.userPublicId,
          );
          if (!actor?.permissions.has(READ_PERMISSION)) {
            this.unsubscribe(subscriber);
            subscriber.ws.close(4403, "Sin permiso");
            return;
          }
          subscriber.checkedAt = now;
        }),
    );
  }
}
