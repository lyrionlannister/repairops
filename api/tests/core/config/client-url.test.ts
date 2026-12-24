import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveClientUrl } from "../../../src/core/config/client-url.js";

describe("resolveClientUrl", () => {
  beforeEach(() => {
    vi.stubEnv("CLIENT_URL", undefined);
    vi.stubEnv("CLIENT_URL_CO", undefined);
    vi.stubEnv("CLIENT_URL_MX", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("con las variables por país configuradas", () => {
    beforeEach(() => {
      vi.stubEnv("CLIENT_URL", "https://app.repairops.com.mx");
      vi.stubEnv("CLIENT_URL_CO", "https://app.repairops.com.co");
      vi.stubEnv("CLIENT_URL_MX", "https://app.repairops.com.mx");
    });

    it("devuelve CLIENT_URL_CO para el Host de Colombia", () => {
      expect(resolveClientUrl("app.repairops.com.co")).toBe("https://app.repairops.com.co");
    });

    it("devuelve CLIENT_URL_MX para el Host de México", () => {
      expect(resolveClientUrl("app.repairops.com.mx")).toBe("https://app.repairops.com.mx");
    });

    it("ignora puerto, mayúsculas y punto final del Host", () => {
      expect(resolveClientUrl("APP.RepairOps.com.co:443")).toBe("https://app.repairops.com.co");
      expect(resolveClientUrl("app.repairops.com.mx.")).toBe("https://app.repairops.com.mx");
    });

    it("devuelve CLIENT_URL para un Host desconocido", () => {
      expect(resolveClientUrl("old.example.com")).toBe("https://app.repairops.com.mx");
      expect(resolveClientUrl("api.repairops.com.mx")).toBe("https://app.repairops.com.mx");
    });

    it("devuelve CLIENT_URL sin Host o con Host vacío", () => {
      expect(resolveClientUrl(undefined)).toBe("https://app.repairops.com.mx");
      expect(resolveClientUrl("")).toBe("https://app.repairops.com.mx");
      expect(resolveClientUrl("   ")).toBe("https://app.repairops.com.mx");
    });

    it("compara el hostname exacto: subdominios y sufijos no cuentan", () => {
      expect(resolveClientUrl("evil.app.repairops.com.co")).toBe("https://app.repairops.com.mx");
      expect(resolveClientUrl("app.repairops.com.co.evil.com")).toBe("https://app.repairops.com.mx");
      expect(resolveClientUrl("repairops.com.mx")).toBe("https://app.repairops.com.mx");
    });

    it("usa el valor configurado, no el dominio por defecto", () => {
      vi.stubEnv("CLIENT_URL_CO", "https://co.ejemplo.test");
      expect(resolveClientUrl("co.ejemplo.test")).toBe("https://co.ejemplo.test");
      expect(resolveClientUrl("app.repairops.com.co")).toBe("https://app.repairops.com.mx");
    });

    it("no lanza con una URL de país mal formada: cae a CLIENT_URL", () => {
      vi.stubEnv("CLIENT_URL_CO", "no-es-una-url");
      expect(resolveClientUrl("app.repairops.com.co")).toBe("https://app.repairops.com.mx");
    });
  });

  describe("sin variables por país (comportamiento previo)", () => {
    it("con solo CLIENT_URL, todo Host previo sigue recibiendo CLIENT_URL", () => {
      vi.stubEnv("CLIENT_URL", "https://app.repairops.com.mx");
      expect(resolveClientUrl("old.example.com")).toBe("https://app.repairops.com.mx");
      expect(resolveClientUrl("localhost:3000")).toBe("https://app.repairops.com.mx");
      expect(resolveClientUrl(undefined)).toBe("https://app.repairops.com.mx");
    });

    it("sin ninguna variable, el default sigue siendo http://localhost:5173", () => {
      expect(resolveClientUrl("localhost:3000")).toBe("http://localhost:5173");
      expect(resolveClientUrl(undefined)).toBe("http://localhost:5173");
    });

    it("los dominios nuevos usan sus defaults aunque no estén configurados", () => {
      expect(resolveClientUrl("app.repairops.com.co")).toBe("https://app.repairops.com.co");
      expect(resolveClientUrl("app.repairops.com.mx")).toBe("https://app.repairops.com.mx");
    });
  });
});
