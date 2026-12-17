import "reflect-metadata";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import type { ChatMessageDao } from "../../../../src/messaging/chats/daos/chat-message.dao.js";
import type { SocketActor } from "../../../../src/core/realtime/socket-auth.js";
import type { MessageDto } from "../../../../src/messaging/chats/types/chats.types.js";

// OWASP M3: el socket de chats revalida permisos cada ciclo (60 s en
// producción, acortado por env en el test) y se cierra al expirar el access
// token o al perder chats.read/chats.read.own / ser desactivado.
const handshakeActors = new Map<string, SocketActor | null>();
let reloadedActor: SocketActor | null = null;

vi.mock("../../../../src/core/realtime/socket-auth.js", () => ({
  isAllowedSocketOrigin: () => true,
  authenticateSocket: (req: { headers: { authorization?: string } }) =>
    Promise.resolve(handshakeActors.get(req.headers.authorization ?? "") ?? null),
  loadSocketActor: () => Promise.resolve(reloadedActor),
}));

const { ChatRealtimeService } =
  await import("../../../../src/messaging/chats/services/chat-realtime.service.js");

const actor = (permissions: string[], overrides: Partial<SocketActor> = {}): SocketActor => ({
  tenantId: "1",
  userId: "1",
  tenantPublicId: "t",
  userPublicId: "u",
  roles: [],
  permissions: new Set(permissions) as SocketActor["permissions"],
  isOwner: false,
  isPlatformAdmin: false,
  accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
  ...overrides,
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("ChatRealtimeService (OWASP M3)", () => {
  let server: Server;
  let service: InstanceType<typeof ChatRealtimeService>;
  let url = "";
  const clients: WebSocket[] = [];

  beforeEach(async () => {
    process.env.CHAT_SOCKET_RECHECK_MS = "30";
    handshakeActors.clear();
    reloadedActor = actor(["chats.read"]);
    const dao = {
      findPhonesOfAssignedNotes: vi.fn().mockResolvedValue(new Set<string>()),
    } as unknown as ChatMessageDao;
    service = new ChatRealtimeService(dao);
    server = createServer();
    service.attach(server, []);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws/chats`;
  });

  afterEach(async () => {
    delete process.env.CHAT_SOCKET_RECHECK_MS;
    for (const client of clients) client.terminate();
    clients.length = 0;
    await new Promise((resolve) => server.close(resolve));
  });

  const connect = (token: string): WebSocket => {
    const ws = new WebSocket(url, { headers: { authorization: token, origin: "http://x" } });
    clients.push(ws);
    return ws;
  };
  const waitOpen = (ws: WebSocket) =>
    new Promise<void>((resolve, reject) => {
      ws.on("open", () => resolve());
      ws.on("error", reject);
    });
  const waitClose = (ws: WebSocket) =>
    new Promise<number>((resolve) => ws.on("close", (code) => resolve(code)));

  it("sin sesión cierra 4401 y sin permiso de chats cierra 4403", async () => {
    handshakeActors.set("cajero", actor(["cash.read"]));
    await expect(waitClose(connect("nadie"))).resolves.toBe(4401);
    await expect(waitClose(connect("cajero"))).resolves.toBe(4403);
  });

  it("al quitarle chats.read, la revalidación cierra el socket", async () => {
    handshakeActors.set("tecnico", actor(["chats.read"]));
    const ws = connect("tecnico");
    await waitOpen(ws);
    reloadedActor = actor(["cash.read"]);
    await expect(waitClose(ws)).resolves.toBe(4403);
  });

  it("al desactivar al usuario (loadSocketActor null) cierra el socket", async () => {
    handshakeActors.set("tecnico", actor(["chats.read.own"]));
    const ws = connect("tecnico");
    await waitOpen(ws);
    reloadedActor = null;
    await expect(waitClose(ws)).resolves.toBe(4403);
  });

  it("cierra al expirar el access token del handshake", async () => {
    handshakeActors.set(
      "tecnico",
      actor(["chats.read"], { accessTokenExpiresAt: Date.now() + 60 }),
    );
    const ws = connect("tecnico");
    await waitOpen(ws);
    await expect(waitClose(ws)).resolves.toBe(4401);
  });

  it("los permisos revalidados reemplazan la foto del handshake", async () => {
    // Entra con alcance propio y sin notas asignadas: no recibe el push.
    handshakeActors.set("tecnico", actor(["chats.read.own"]));
    reloadedActor = actor(["chats.read.own"]);
    const ws = connect("tecnico");
    await waitOpen(ws);
    const received: string[] = [];
    ws.on("message", (data) => received.push(String(data)));
    const message = { id: "m1", content: "hola" } as MessageDto;
    service.broadcastMessage("1", "5215500000000", message);
    await wait(60);
    expect(received).toEqual([]);

    // Le dan chats.read: tras la revalidación el mismo socket ya recibe.
    reloadedActor = actor(["chats.read"]);
    await wait(120);
    service.broadcastMessage("1", "5215500000000", message);
    await wait(60);
    expect(received).toHaveLength(1);
    expect(JSON.parse(received[0]).type).toBe("chat:message");
  });
});
