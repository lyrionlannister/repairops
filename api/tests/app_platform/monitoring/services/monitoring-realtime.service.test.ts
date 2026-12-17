import "reflect-metadata";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import type { SystemMonitoringService } from "../../../../src/app_platform/monitoring/services/system-monitoring.service.js";
import type { SocketActor } from "../../../../src/core/realtime/socket-auth.js";

const actors = new Map<string, SocketActor | null>();

vi.mock("../../../../src/core/realtime/socket-auth.js", () => ({
  isAllowedSocketOrigin: () => true,
  authenticateSocket: (req: { headers: { authorization?: string } }) =>
    Promise.resolve(actors.get(req.headers.authorization ?? "") ?? null),
  loadSocketActor: () => Promise.resolve(null),
}));

const { MonitoringRealtimeService } =
  await import("../../../../src/app_platform/monitoring/services/monitoring-realtime.service.js");

const actor = (permissions: string[]): SocketActor => ({
  tenantId: "1",
  userId: "1",
  tenantPublicId: "t",
  userPublicId: "u",
  roles: [],
  permissions: new Set(permissions) as SocketActor["permissions"],
  isOwner: false,
  isPlatformAdmin: false,
  accessTokenExpiresAt: null,
});

describe("MonitoringRealtimeService", () => {
  let server: Server;
  let url = "";
  const report = vi.fn();

  beforeEach(async () => {
    actors.set("admin", actor(["platform.monitoring.read"]));
    actors.set("owner", actor(["customers.read"]));
    report.mockResolvedValue({ checkedAt: "2026-12-14T00:00:00.000Z" });
    server = createServer();
    const service = new MonitoringRealtimeService({ report } as unknown as SystemMonitoringService);
    service.attach(server, []);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws/monitoring`;
  });

  afterEach(async () => {
    report.mockReset();
    await new Promise((resolve) => server.close(resolve));
  });

  const connect = (token: string) =>
    new WebSocket(url, { headers: { authorization: token, origin: "http://x" } });

  it("cierra con 4403 a quien no tiene platform.monitoring.read y no consulta métricas", async () => {
    const ws = connect("owner");
    const code = await new Promise<number>((resolve) => ws.on("close", (c) => resolve(c)));
    expect(code).toBe(4403);
    expect(report).not.toHaveBeenCalled();
  });

  it("cierra con 4401 sin sesión", async () => {
    const ws = connect("nadie");
    const code = await new Promise<number>((resolve) => ws.on("close", (c) => resolve(c)));
    expect(code).toBe(4401);
  });

  it("al admin de plataforma le empuja la foto al conectar", async () => {
    const ws = connect("admin");
    const message = await new Promise<string>((resolve) =>
      ws.on("message", (data) => resolve(String(data))),
    );
    expect(JSON.parse(message)).toEqual({
      type: "monitoring:snapshot",
      report: { checkedAt: "2026-12-14T00:00:00.000Z" },
    });
    ws.close();
  });
});
