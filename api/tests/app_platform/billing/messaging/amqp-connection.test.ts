import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const connect = vi.hoisted(() => vi.fn());
vi.mock("amqplib", () => ({ default: { connect } }));

/** Los archivos de prueba comparten módulos ya cargados: sin reiniciarlos el mock no aplica. */
vi.resetModules();
const { AmqpConnection } = await import(
  "../../../../src/app_platform/billing/messaging/amqp-connection.js"
);

beforeEach(() => {
  vi.useFakeTimers();
  connect.mockReset().mockRejectedValue(new Error("ECONNREFUSED"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("AmqpConnection", () => {
  it("espera de 1 a 30 s, duplicando, entre intentos de conexión", async () => {
    const connection = new AmqpConnection("amqp://user:secret@localhost/vhost", "payments");
    for (const seconds of [1, 2, 4, 8, 16, 30, 30]) {
      const before = connect.mock.calls.length;
      await expect(connection.confirmChannel()).rejects.toThrow();
      await expect(connection.confirmChannel()).rejects.toThrow();
      expect(connect.mock.calls.length).toBe(before + 1);
      await vi.advanceTimersByTimeAsync(seconds * 1000);
    }
    await connection.close();
  });

  it("toma el usuario de la URL, decodificado", () => {
    expect(new AmqpConnection("amqp://repair%40ops:x@localhost", "p").username).toBe("repair@ops");
  });

  it("cerrada no vuelve a conectar", async () => {
    const connection = new AmqpConnection("amqp://user:secret@localhost", "payments");
    await connection.close();
    await expect(connection.confirmChannel()).rejects.toThrow();
    expect(connect).not.toHaveBeenCalled();
  });
});
