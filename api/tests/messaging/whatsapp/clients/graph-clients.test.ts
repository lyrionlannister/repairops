import { describe, expect, it, vi, afterEach } from "vitest";
import { createTemplate, deleteTemplate, listTemplates } from "../../../../src/messaging/whatsapp/clients/graph-templates.client.js";
import { uploadTemplateSample } from "../../../../src/messaging/whatsapp/clients/graph-media.client.js";
import type { TemplateDefinition } from "../../../../src/messaging/whatsapp/types/whatsapp-template.types.js";
import { getDisplayPhoneNumber, verifyAccountCredentials } from "../../../../src/messaging/whatsapp/clients/graph-account.client.js";
import { sendTextMessage } from "../../../../src/messaging/whatsapp/clients/graph-messages.client.js";
import { WhatsappGraphApiError } from "../../../../src/messaging/whatsapp/clients/graph-http.js";

const orderReadyDefinition: TemplateDefinition = {
  metaName: "orden_lista_recoger",
  category: "UTILITY",
  language: "es_MX",
  components: [
    {
      type: "BODY",
      text: "Hola {{nombre}}, tu equipo {{modelo}} ya está listo.",
      example: {
        body_text_named_params: [
          { param_name: "nombre", example: "Ana" },
          { param_name: "modelo", example: "A52" },
        ],
      },
    },
    { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Gracias" }] },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("clientes Graph", () => {
  it("listTemplates returns the data array on success", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ id: "1", name: "order_ready", status: "APPROVED" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const templates = await listTemplates("waba-1", "token-1");
    expect(templates).toEqual([{ id: "1", name: "order_ready", status: "APPROVED" }]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/waba-1/message_templates"),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
      }),
    );
  });

  it("listTemplates sigue la paginación de Meta", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ id: "1" }], paging: { cursors: { after: "c1" }, next: "x" } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ id: "2" }], paging: { cursors: { after: "c2" } } }) });
    vi.stubGlobal("fetch", fetchMock);

    expect((await listTemplates("waba-1", "token-1")).map((t) => t.id)).toEqual(["1", "2"]);
    expect(fetchMock.mock.calls[1]?.[0]).toContain("after=c1");
  });

  it("createTemplate manda los componentes completos con parámetros nombrados", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "9", status: "PENDING" }) });
    vi.stubGlobal("fetch", fetchMock);

    await createTemplate("waba-1", "token-1", orderReadyDefinition);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/waba-1/message_templates");
    expect(JSON.parse(init.body as string)).toEqual({
      name: "orden_lista_recoger",
      language: "es_MX",
      category: "UTILITY",
      parameter_format: "NAMED",
      components: orderReadyDefinition.components,
    });
  });

  it("deleteTemplate borra solo el idioma indicado con hsm_id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    vi.stubGlobal("fetch", fetchMock);

    await deleteTemplate("waba-1", "token-1", "aviso", "123");
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/waba-1/message_templates?name=aviso&hsm_id=123");
  });

  it("uploadTemplateSample abre sesión con el app id y sube con OAuth", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "upload:abc" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ h: "handle-1" }) });
    vi.stubGlobal("fetch", fetchMock);

    const handle = await uploadTemplateSample("app-1", "token-1", { body: Buffer.from("png"), mimeType: "image/png", fileName: "a.png" });
    expect(handle).toBe("handle-1");
    expect(fetchMock.mock.calls[0]?.[0]).toContain("/app-1/uploads?file_name=a.png&file_length=3&file_type=image%2Fpng");
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toContain("/upload:abc");
    expect(init.headers).toEqual(expect.objectContaining({ Authorization: "OAuth token-1", file_offset: "0" }));
  });

  it("createTemplate throws WhatsappGraphApiError when Meta rejects", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: "Template name already exists" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      createTemplate("waba-1", "token-1", orderReadyDefinition),
    ).rejects.toThrow(WhatsappGraphApiError);
  });

  it("sendTextMessage posts a free-text payload to /{phone_number_id}/messages", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: "wamid-1" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendTextMessage("phone-1", "token-1", "5215500000000", "hola");

    expect(result).toEqual({ messages: [{ id: "wamid-1" }] });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: "whatsapp",
      to: "5215500000000",
      type: "text",
      text: { body: "hola" },
    });
  });

  describe("verifyAccountCredentials", () => {
    it("resolves when the phone number id matches and the waba is reachable", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "phone-1" }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [] }) });
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        verifyAccountCredentials("waba-1", "phone-1", "token-1"),
      ).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining("/phone-1?fields=id"),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
        }),
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining("/waba-1/message_templates"),
        expect.anything(),
      );
    });

    it("throws WhatsappGraphApiError when the token is invalid", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: "Invalid OAuth access token" } }),
      });
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        verifyAccountCredentials("waba-1", "phone-1", "bad-token"),
      ).rejects.toThrow(WhatsappGraphApiError);
    });

    it("throws WhatsappGraphApiError when the phoneNumberId doesn't match the token", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id: "other-phone" }),
      });
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        verifyAccountCredentials("waba-1", "phone-1", "token-1"),
      ).rejects.toThrow(WhatsappGraphApiError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("throws WhatsappGraphApiError when the waba isn't reachable with that token", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ id: "phone-1" }) })
        .mockResolvedValueOnce({
          ok: false,
          status: 403,
          json: async () => ({ error: { message: "Unsupported get request" } }),
        });
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        verifyAccountCredentials("waba-1", "phone-1", "token-1"),
      ).rejects.toThrow(WhatsappGraphApiError);
    });
  });
});

describe("getDisplayPhoneNumber", () => {
  it("reduce el numero visible a digitos", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ display_phone_number: "+52 1 55 1234 5678", id: "p1" }) }),
    );
    await expect(getDisplayPhoneNumber("p1", "tok")).resolves.toBe("5215512345678");
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain("/p1?fields=display_phone_number");
  });

  it("falla con claridad si Meta no devuelve el numero", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "p1" }) }));
    await expect(getDisplayPhoneNumber("p1", "tok")).rejects.toThrow("display_phone_number");
  });

  it("propaga el error de Meta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { message: "token invalido" } }) }),
    );
    await expect(getDisplayPhoneNumber("p1", "tok")).rejects.toBeInstanceOf(WhatsappGraphApiError);
  });
});
