import type { Server as HttpServer, IncomingMessage } from "node:http";
import { singleton } from "tsyringe";
import { WebSocket, WebSocketServer } from "ws";
import type { Permission } from "../../../identity/authz/permissions.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { authenticateSocket, isAllowedSocketOrigin } from "../../../core/realtime/socket-auth.js";
import { ChatMessageDao } from "../daos/chat-message.dao.js";
import { canAccessConversation } from "../helpers/chats.helpers.js";
import type { MessageDto } from "../types/chats.types.js";

const WS_PATH = "/ws/chats";

interface Connection {
  ws: WebSocket;
  tenantId: string;
  userId: string;
  roles: readonly string[];
  permissions: ReadonlySet<Permission>;
  isOwner: boolean;
  isPlatformAdmin: boolean;
}

// Empuja los mensajes de chat ya grabados (ver ChatsService.recordMessage) a
// quien tenga la conversacion abierta, para que el inbox se comporte como un
// chat real sin que el cliente tenga que hacer polling. Nunca es la fuente de
// verdad: si el socket se cae, el historial sigue disponible por GET /chats.
@singleton()
export class ChatRealtimeService {
  private readonly byTenant = new Map<string, Set<Connection>>();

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
        console.error("Error autenticando socket de chats:", error);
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
    const connection: Connection = {
      ws,
      tenantId: actor.tenantId,
      userId: actor.userId,
      roles: actor.roles,
      permissions: actor.permissions,
      isOwner: actor.isOwner,
      isPlatformAdmin: actor.isPlatformAdmin,
    };
    this.add(connection);
    ws.on("close", () => this.remove(connection));
    ws.on("error", () => this.remove(connection));
  }

  private add(connection: Connection): void {
    const set = this.byTenant.get(connection.tenantId) ?? new Set<Connection>();
    set.add(connection);
    this.byTenant.set(connection.tenantId, set);
  }

  private remove(connection: Connection): void {
    const set = this.byTenant.get(connection.tenantId);
    set?.delete(connection);
    if (set && set.size === 0) this.byTenant.delete(connection.tenantId);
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
        console.error("Error enviando mensaje de chat por socket:", error);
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
