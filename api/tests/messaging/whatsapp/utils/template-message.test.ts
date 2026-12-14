import { describe, expect, it } from "vitest";
import { buildTemplateMessageComponents } from "../../../../src/messaging/whatsapp/utils/template-message.js";
import type { TemplateComponent } from "../../../../src/messaging/whatsapp/types/whatsapp-template.types.js";

describe("buildTemplateMessageComponents", () => {
  it("arma encabezado, cuerpo y botones dinámicos", () => {
    const components: TemplateComponent[] = [
      { type: "HEADER", format: "DOCUMENT", example: { header_handle: ["h"] } },
      { type: "BODY", text: "Hola {{nombre}}, tu {{modelo}}" },
      {
        type: "BUTTONS",
        buttons: [
          { type: "QUICK_REPLY", text: "Ok" },
          { type: "URL", text: "Ver", url: "https://x.mx/{{1}}" },
          { type: "COPY_CODE", example: "ABC" },
        ],
      },
    ];
    const message = buildTemplateMessageComponents(
      { category: "MARKETING", components },
      { nombre: "Ana", modelo: "Moto G", boton_2: "nota-1", boton_3: "DESC10" },
      { kind: "media", storageKey: "k", mimeType: "application/pdf", fileName: "nota.pdf" },
      "media-1",
    );
    expect(message).toEqual([
      { type: "header", parameters: [{ type: "document", document: { id: "media-1", filename: "nota.pdf" } }] },
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "nombre", text: "Ana" },
          { type: "text", parameter_name: "modelo", text: "Moto G" },
        ],
      },
      { type: "button", sub_type: "url", index: "1", parameters: [{ type: "text", text: "nota-1" }] },
      { type: "button", sub_type: "copy_code", index: "2", parameters: [{ type: "coupon_code", coupon_code: "DESC10" }] },
    ]);
  });

  it("manda el código en cuerpo y botón para autenticación", () => {
    const message = buildTemplateMessageComponents({ category: "AUTHENTICATION", components: [] }, { codigo: "123456" }, null, null);
    expect(message).toEqual([
      { type: "body", parameters: [{ type: "text", text: "123456" }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "123456" }] },
    ]);
  });

  it("falla si el encabezado con archivo no tiene archivo", () => {
    expect(() =>
      buildTemplateMessageComponents(
        { category: "UTILITY", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "x" }] },
        {},
        null,
        null,
      ),
    ).toThrow("La plantilla no tiene el archivo del encabezado");
  });

  it("omite componentes sin parámetros", () => {
    expect(buildTemplateMessageComponents({ category: "UTILITY", components: [{ type: "BODY", text: "Hola" }] }, {}, null, null)).toEqual([]);
  });
});
