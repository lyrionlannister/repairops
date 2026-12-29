import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { closeServer } from "../../../src/core/http/close-server.js";

async function listening(onRequest: (finish: () => void) => void): Promise<[Server, string]> {
  const server = createServer((_req, res) => onRequest(() => res.end("ok")));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return [server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`];
}

describe("closeServer", () => {
  it("deja de aceptar y espera la petición en curso", async () => {
    let finish: () => void = () => undefined;
    let arrived: () => void = () => undefined;
    const received = new Promise<void>((resolve) => (arrived = resolve));
    const [server, url] = await listening((end) => {
      finish = end;
      arrived();
    });
    const response = fetch(url, { headers: { connection: "close" } });
    await received;
    let closed = false;

    const closing = closeServer(server, 5000).then(() => (closed = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(server.listening).toBe(false);
    expect(closed).toBe(false);

    finish();
    expect(await (await response).text()).toBe("ok");
    await closing;
  });

  it("vencido el plazo corta lo que siga abierto", async () => {
    let arrived: () => void = () => undefined;
    const received = new Promise<void>((resolve) => (arrived = resolve));
    const [server, url] = await listening(() => arrived());
    const response = fetch(url).catch((error: Error) => error);
    await received;

    await closeServer(server, 20);

    expect(await response).toMatchObject({ name: "TypeError" });
  });
});
