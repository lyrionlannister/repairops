import { describe, expect, it } from "vitest";
import {
  isInternalHost,
  parseAutomationAllowlist,
  validateAutomationUrl,
} from "../../../../src/core/common/utils/automation-url.js";

// OWASP B1: la URL de automatización no puede apuntar a la red interna ni
// salir sin lista de dominios en producción.
describe("validateAutomationUrl", () => {
  const prod = (url: string, allowlist: string) =>
    validateAutomationUrl(url, parseAutomationAllowlist(allowlist), true);
  const dev = (url: string, allowlist: string) =>
    validateAutomationUrl(url, parseAutomationAllowlist(allowlist), false);

  it("en producción sin lista la automatización queda deshabilitada", () => {
    expect(prod("https://n8n.ejemplo.com/webhook/x", "").ok).toBe(false);
    expect(prod("http://automation:5678/webhook/x", "").ok).toBe(false);
  });

  it("fuera de producción sin lista permite http/https local, nunca metadata", () => {
    expect(dev("http://localhost:5678/webhook/x", "").ok).toBe(true);
    expect(dev("https://n8n.ejemplo.com/webhook/x", "").ok).toBe(true);
    expect(dev("http://169.254.169.254/latest/meta-data/", "").ok).toBe(false);
    expect(dev("http://metadata.google.internal/", "").ok).toBe(false);
  });

  it("dominio de la lista: https y subdominios sí, http y otros dominios no", () => {
    expect(prod("https://ejemplo.com/webhook/x", "ejemplo.com").ok).toBe(true);
    expect(prod("https://n8n.ejemplo.com/webhook/x", "ejemplo.com").ok).toBe(true);
    expect(prod("http://n8n.ejemplo.com/webhook/x", "ejemplo.com").ok).toBe(false);
    expect(prod("https://ejemplo.com.evil.com/webhook/x", "ejemplo.com").ok).toBe(false);
    expect(prod("https://otro.com/webhook/x", "ejemplo.com").ok).toBe(false);
  });

  it("red interna solo si se declara exacta con http://host:puerto", () => {
    const list = "http://automation:5678";
    expect(prod("http://automation:5678/webhook/whatsapp-inbound", list).ok).toBe(true);
    expect(prod("http://automation:9999/webhook/x", list).ok).toBe(false);
    expect(prod("http://redis:6379/", list).ok).toBe(false);
    // Declarar el dominio padre no habilita un host interno por subdominio.
    expect(prod("https://localhost.ejemplo.com/", "ejemplo.com").ok).toBe(true);
    expect(prod("http://127.0.0.1:5678/", "ejemplo.com").ok).toBe(false);
  });

  it("bloquea rangos privados y metadata aunque el esquema sea https", () => {
    const list = "ejemplo.com";
    for (const url of [
      "https://10.0.0.5/webhook/x",
      "https://172.16.0.9/webhook/x",
      "https://192.168.1.10/webhook/x",
      "https://127.0.0.1/webhook/x",
      "https://169.254.169.254/latest/meta-data/",
      "https://[::1]/webhook/x",
      "https://[fd00::1]/webhook/x",
      "https://localhost/webhook/x",
      "https://servicio.internal/webhook/x",
    ]) {
      expect(prod(url, list).ok, url).toBe(false);
    }
  });

  it("una IP privada declarada exacta sí pasa (decisión del operador)", () => {
    expect(prod("http://10.0.0.5:5678/webhook/x", "http://10.0.0.5:5678").ok).toBe(true);
    expect(prod("http://10.0.0.6:5678/webhook/x", "http://10.0.0.5:5678").ok).toBe(false);
  });

  it("rechaza esquemas no http/https, credenciales y URLs inválidas", () => {
    const list = "ejemplo.com";
    expect(prod("file:///etc/passwd", list).ok).toBe(false);
    expect(prod("gopher://ejemplo.com/", list).ok).toBe(false);
    expect(prod("https://user:pass@ejemplo.com/webhook/x", list).ok).toBe(false);
    expect(prod("no-es-una-url", list).ok).toBe(false);
  });

  it("puerto declarado en la entrada se exige", () => {
    expect(prod("https://ejemplo.com:8443/webhook/x", "https://ejemplo.com:8443").ok).toBe(true);
    expect(prod("https://ejemplo.com/webhook/x", "https://ejemplo.com:8443").ok).toBe(false);
    expect(prod("https://ejemplo.com:8443/webhook/x", "ejemplo.com:8443").ok).toBe(true);
    expect(prod("http://ejemplo.com:8443/webhook/x", "ejemplo.com:8443").ok).toBe(false);
  });
});

describe("isInternalHost", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.31.255.1",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fe80::1",
    "fd12::1",
    "::ffff:7f00:1",
    "localhost",
    "db.local",
    "metadata.google.internal",
  ])("%s es interno", (host) => {
    expect(isInternalHost(host)).toBe(true);
  });

  it.each(["8.8.8.8", "172.32.0.1", "n8n.ejemplo.com", "automation"])(
    "%s no es interno por sí solo",
    (host) => {
      expect(isInternalHost(host)).toBe(false);
    },
  );
});
