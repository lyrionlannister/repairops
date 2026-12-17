import { describe, expect, it } from "vitest";
import { headerValueErrors, templateComponentErrors } from "../../../../src/messaging/whatsapp/utils/template-components.js";
import type { TemplateComponent } from "../../../../src/messaging/whatsapp/types/whatsapp-template.types.js";

const body = (text: string, examples: Array<[string, string]> = []): TemplateComponent => ({
  type: "BODY",
  text,
  example: { body_text_named_params: examples.map(([param_name, example]) => ({ param_name, example })) },
});

describe("templateComponentErrors", () => {
  it("acepta una plantilla completa de utilidad", () => {
    const components: TemplateComponent[] = [
      { type: "HEADER", format: "TEXT", text: "Hola {{nombre}}", example: { header_text_named_params: [{ param_name: "nombre", example: "Ana" }] } },
      body("Tu equipo {{modelo}} está listo", [["modelo", "iPhone"]]),
      { type: "FOOTER", text: "Taller" },
      {
        type: "BUTTONS",
        buttons: [
          { type: "QUICK_REPLY", text: "Gracias" },
          { type: "QUICK_REPLY", text: "Llamar" },
          { type: "URL", text: "Ver nota", url: "https://x.mx/n/{{1}}", example: ["https://x.mx/n/abc"] },
          { type: "PHONE_NUMBER", text: "Llamar", phone_number: "+5215512345678" },
        ],
      },
    ];
    expect(templateComponentErrors("UTILITY", components)).toEqual([]);
  });

  it("exige cuerpo y un ejemplo por variable", () => {
    expect(templateComponentErrors("UTILITY", [])).toEqual(["Agrega al menos el cuerpo"]);
    expect(templateComponentErrors("UTILITY", [{ type: "FOOTER", text: "x" }])).toEqual(["Agrega el cuerpo"]);
    expect(templateComponentErrors("UTILITY", [body("Hola {{nombre}}")])).toEqual([
      'Cuerpo: falta el ejemplo de la variable "nombre"',
    ]);
    expect(templateComponentErrors("UTILITY", [body("Hola {{Nombre}}")])[0]).toContain("minúsculas");
  });

  it("aplica los límites de Meta", () => {
    expect(templateComponentErrors("UTILITY", [body("x".repeat(1025))])[0]).toContain("1024");
    expect(templateComponentErrors("UTILITY", [body("ok"), { type: "FOOTER", text: "{{a}}" }])).toEqual(["Pie: no admite variables"]);
    const tooMany = Array.from({ length: 11 }, () => ({ type: "QUICK_REPLY" as const, text: "a" }));
    expect(templateComponentErrors("UTILITY", [body("ok"), { type: "BUTTONS", buttons: tooMany }])[0]).toContain("de 1 a 10");
    const urls = Array.from({ length: 3 }, () => ({ type: "URL" as const, text: "a", url: "https://a.mx" }));
    expect(templateComponentErrors("UTILITY", [body("ok"), { type: "BUTTONS", buttons: urls }])).toContain("Botones: máximo 2 de URL");
  });

  it("exige que las respuestas rápidas vayan juntas y la variable de URL al final", () => {
    const errors = templateComponentErrors("MARKETING", [
      body("ok"),
      {
        type: "BUTTONS",
        buttons: [
          { type: "QUICK_REPLY", text: "a" },
          { type: "URL", text: "b", url: "https://a.mx/{{1}}/x" },
          { type: "QUICK_REPLY", text: "c" },
        ],
      },
    ]);
    expect(errors).toContain("Botones: las respuestas rápidas deben ir juntas");
    expect(errors).toContain("Botón 2: la URL admite solo la variable {{1}} al final");
  });

  it("valida la forma propia de autenticación", () => {
    const ok: TemplateComponent[] = [
      { type: "BODY", add_security_recommendation: true },
      { type: "FOOTER", code_expiration_minutes: 10 },
      { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: "Copiar" }] },
    ];
    expect(templateComponentErrors("AUTHENTICATION", ok)).toEqual([]);
    expect(templateComponentErrors("AUTHENTICATION", [{ type: "HEADER", format: "TEXT", text: "x" }, ...ok])).toEqual([
      "Una plantilla de autenticación no lleva encabezado",
    ]);
    expect(templateComponentErrors("AUTHENTICATION", [ok[0], { type: "FOOTER", code_expiration_minutes: 91 }, ok[2]])[0]).toContain("1 a 90");
    expect(templateComponentErrors("UTILITY", [body("ok"), ok[2]])[0]).toContain("solo va en plantillas de autenticación");
  });

  it("exige el archivo de ejemplo en encabezados con archivo", () => {
    expect(templateComponentErrors("MARKETING", [{ type: "HEADER", format: "IMAGE" }, body("ok")])).toEqual([
      "Encabezado: sube el archivo de ejemplo",
    ]);
  });
});

describe("headerValueErrors", () => {
  const image: TemplateComponent[] = [{ type: "HEADER", format: "IMAGE", example: { header_handle: ["h"] } }, body("ok")];

  it("rechaza un archivo subido en otro ámbito", () => {
    const value = { kind: "media", storageKey: "chat-media/otro", mimeType: "image/png", fileName: "a.png" };
    expect(headerValueErrors(image, value, "whatsapp-templates/platform/")).toEqual(["Encabezado: sube el archivo de nuevo"]);
  });

  it("acepta el archivo del mismo ámbito y formato", () => {
    const value = { kind: "media", storageKey: "whatsapp-templates/platform/x", mimeType: "image/png", fileName: "a.png" };
    expect(headerValueErrors(image, value, "whatsapp-templates/platform/")).toEqual([]);
    expect(headerValueErrors(image, { ...value, mimeType: "application/pdf" }, "whatsapp-templates/platform/")).toEqual([
      "Encabezado: el archivo no corresponde al formato elegido",
    ]);
  });

  it("pide ubicación válida y rechaza valores sobrantes", () => {
    const location: TemplateComponent[] = [{ type: "HEADER", format: "LOCATION" }, body("ok")];
    expect(headerValueErrors(location, null, "p/")).toEqual(["Encabezado: falta la ubicación"]);
    expect(headerValueErrors(location, { kind: "location", latitude: 19.4, longitude: -99.1 }, "p/")).toEqual([]);
    expect(headerValueErrors([body("ok")], { kind: "location", latitude: 1, longitude: 1 }, "p/")).toHaveLength(1);
  });
});
