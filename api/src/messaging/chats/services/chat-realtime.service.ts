import { logger } from "../../../core/logging/logger.js";
import type { Server as HttpServer, IncomingMessage } from "node:http";
import { singleton } from "tsyringe";
import { WebSocket, WebSocketServer } from "ws";
import type { Permission } from "../../../identity/authz/permissions.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { optionalEnvNumber } from "../../../core/config/env.js";
import {
  authenticateSocket,
  isAllowedSocketOrigin,
  loadSocketActor,
} from "../../../core/realtime/socket-auth.js";
import { ChatMessageDao } from "../daos/chat-message.dao.js";
import { canAccessConversation } from "../helpers/chats.helpers.js";
import type { MessageDto } from "../types/chats.types.js";

const WS_PATH = "/ws/chats";
// Revalidación periódica de acceso (OWASP M3), mismo criterio que el socket
// de monitoreo: quitar el permiso o desactivar al usuario le corta el push
// en vivo sin esperar a que cierre la pestaña. La variable solo existe para
// acortar el ciclo en tests.
export const CHAT_ACCESS_RECHECK_MS = 60_000;
const READ_PERMISSIONS: readonly Permission[] = ["chats.read", "chats.read.own"];

interface Connection {
  ws: WebSocket;
  tenantId: string;
  userId: string;
  tenantPublicId: string;
  userPublicId: string;
  roles: readonly string[];
  permissions: ReadonlySet<Permission>;
  isOwner: boolean;
  isPlatformAdmin: boolean;
  accessTokenExpiresAt: number | null;
  checkedAt: number;
  expiryTimer: NodeJS.Timeout | null;
}

function hasChatRead(permissions: ReadonlySet<Permission>): boolean {
  return READ_PERMISSIONS.some((permission) => permissions.has(permission));
}

// Empuja los mensajes de chat ya grabados (ver ChatsService.recordMessage) a
// quien tenga la conversacion abierta, para que el inbox se comporte como un
// chat real sin que el cliente tenga que hacer polling. Nunca es la fuente de
// verdad: si el socket se cae, el historial sigue disponible por GET /chats.
//
// Los permisos NO quedan congelados en el handshake (OWASP M3): cada 60 s se
// releen de la base (loadSocketActor, que también rechaza usuarios
// desactivados) y el socket se cierra si perdió chats.read/chats.read.own.
// Además se cierra al expirar el access token del handshake: el cliente
// renueva la sesión por HTTP y reconecta con un token fresco.
@singleton()
export class ChatRealtimeService {
  private readonly byTenant = new Map<string, Set<Connection>>();
  private recheckTimer: NodeJS.Timeout | null = null;
  private rechecking = false;

  constructor(private chatMessageDao: ChatMessageDao) {}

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
        logger.error("Error autenticando socket de chats", error);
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
    if (!hasChatRead(actor.permissions)) {
      ws.close(4403, "Sin permiso");
      return;
    }
    if (actor.accessTokenExpiresAt !== null && actor.accessTokenExpiresAt <= Date.now()) {
      ws.close(4401, "Sesión expirada");
      return;
    }
    const connection: Connection = {
      ws,
      tenantId: actor.tenantId,
      userId: actor.userId,
      tenantPublicId: actor.tenantPublicId,
      userPublicId: actor.userPublicId,
      roles: actor.roles,
      permissions: actor.permissions,
      isOwner: actor.isOwner,
      isPlatformAdmin: actor.isPlatformAdmin,
      accessTokenExpiresAt: actor.accessTokenExpiresAt,
      checkedAt: Date.now(),
      expiryTimer: null,
    };
    this.add(connection);
    ws.on("close", () => this.remove(connection));
    ws.on("error", () => this.remove(connection));
    this.scheduleExpiry(connection);
    this.startRecheck();
  }

  private add(connection: Connection): void {
    const set = this.byTenant.get(connection.tenantId) ?? new Set<Connection>();
    set.add(connection);
    this.byTenant.set(connection.tenantId, set);
  }

  private remove(connection: Connection): void {
    if (connection.expiryTimer) {
      clearTimeout(connection.expiryTimer);
      connection.expiryTimer = null;
    }
    const set = this.byTenant.get(connection.tenantId);
    set?.delete(connection);
    if (set && set.size === 0) this.byTenant.delete(connection.tenantId);
    if (this.byTenant.size === 0) this.stopRecheck();
  }

  private close(connection: Connection, code: number, reason: string): void {
    this.remove(connection);
    if (
      connection.ws.readyState === WebSocket.OPEN ||
      connection.ws.readyState === WebSocket.CONNECTING
    ) {
      connection.ws.close(code, reason);
    }
  }

  // Cierre al expirar el access token (15 min): sin esto el socket vivía
  // con la foto de permisos del handshake indefinidamente.
  private scheduleExpiry(connection: Connection): void {
    if (connection.accessTokenExpiresAt === null) return;
    const delay = connection.accessTokenExpiresAt - Date.now();
    connection.expiryTimer = setTimeout(
      () => this.close(connection, 4401, "Sesión expirada"),
      Math.max(delay, 0),
    );
    connection.expiryTimer.unref?.();
  }

  private startRecheck(): void {
    if (this.recheckTimer) return;
    const interval = optionalEnvNumber("CHAT_SOCKET_RECHECK_MS", CHAT_ACCESS_RECHECK_MS);
    this.recheckTimer = setInterval(() => void this.recheckAccess(), interval);
    this.recheckTimer.unref?.();
  }

  private stopRecheck(): void {
    if (!this.recheckTimer) return;
    clearInterval(this.recheckTimer);
    this.recheckTimer = null;
  }

  private async recheckAccess(): Promise<void> {
    if (this.rechecking) return;
    this.rechecking = true;
    try {
      const now = Date.now();
      const interval = optionalEnvNumber("CHAT_SOCKET_RECHECK_MS", CHAT_ACCESS_RECHECK_MS);
      const connections = [...this.byTenant.values()].flatMap((set) => [...set]);
      await Promise.all(
        connections
          .filter((connection) => now - connection.checkedAt >= interval)
          .map(async (connection) => {
            if (
              connection.accessTokenExpiresAt !== null &&
              connection.accessTokenExpiresAt <= now
            ) {
              this.close(connection, 4401, "Sesión expirada");
              return;
            }
            const actor = await loadSocketActor(connection.tenantPublicId, connection.userPublicId);
            // null = usuario desactivado/borrado o bloqueado por MFA;
            // sin chats.read/.own ya no debe recibir push en vivo.
            if (!actor || !hasChatRead(actor.permissions)) {
              this.close(connection, 4403, "Sin permiso");
              return;
            }
            connection.roles = actor.roles;
            connection.permissions = actor.permissions;
            connection.isOwner = actor.isOwner;
            connection.isPlatformAdmin = actor.isPlatformAdmin;
            connection.checkedAt = now;
          }),
      );
    } catch (error) {
      logger.error("Error revalidando sockets de chats", error);
    } finally {
      this.rechecking = false;
    }
  }

  // Llamar siempre dentro del runWithTenant de quien escribió el mensaje
  // (ChatsService.recordMessage ya corre ahí). Cada socket del tenant se
  // filtra con la misma regla que GET /chats/:sessionId (chats.read /
  // chats.read.own), así un técnico con alcance propio no recibe push de
  // conversaciones que no son suyas.
  broadcastMessage(tenantId: string, sessionId: string, message: MessageDto): void {
    const connections = this.byTenant.get(tenantId);
    if (!connections || connections.size === 0) return;

    for (const connection of connections) {
      this.sendIfAuthorized(connection, sessionId, message).catch((error) => {
        logger.error("Error enviando mensaje de chat por socket", error);
      });
    }
  }

  private async sendIfAuthorized(
    connection: Connection,
    sessionId: string,
    message: MessageDto,
  ): Promise<void> {
    if (connection.ws.readyState !== WebSocket.OPEN) return;
    const allowed = await runWithTenant(
      connection.tenantId,
      () => canAccessConversation(this.chatMessageDao, sessionId, "read"),
      null,
      {
        userId: connection.userId,
        roles: connection.roles,
        permissions: connection.permissions,
        isOwner: connection.isOwner,
        isPlatformAdmin: connection.isPlatformAdmin,
      },
    );
    if (!allowed) return;
    connection.ws.send(JSON.stringify({ type: "chat:message", sessionId, message }));
  }
}
