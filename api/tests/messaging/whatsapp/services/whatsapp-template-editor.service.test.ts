import { describe, expect, it, vi } from "vitest";
import { WhatsappTemplateEditorService } from "../../../../src/messaging/whatsapp/services/whatsapp-template-editor.service.js";
import { WhatsappGraphApiError } from "../../../../src/messaging/whatsapp/clients/graph-http.js";
import { WhatsappTemplateConflictError, WhatsappTemplateInvalidError } from "../../../../src/messaging/whatsapp/errors/whatsapp-template.errors.js";
import type { WhatsappTemplateSyncService } from "../../../../src/messaging/whatsapp/services/whatsapp-template-sync.service.js";
import type { WhatsappTemplateMediaService } from "../../../../src/messaging/whatsapp/services/whatsapp-template-media.service.js";
import type { TemplateScope, TemplateStore } from "../../../../src/messaging/whatsapp/types/whatsapp-template-scope.types.js";
import type { WhatsappTemplateCatalogEntry } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-catalog-entry.entity.js";
import type { CreateWhatsappTemplateDto } from "../../../../src/messaging/whatsapp/dtos/create-whatsapp-template.dto.js";

const credentials = { wabaId: "waba-1", phoneNumberId: "phone-1", accessToken: "token", appId: "app-1" };
const dto: CreateWhatsappTemplateDto = {
  key: "aviso",
  metaName: "aviso",
  category: "UTILITY",
  language: "es_MX",
  components: [{ type: "BODY", text: "Hola" }],
};
const saved = { id: "5", publicId: "u", tenantId: null, ...dto, headerValue: null } as unknown as WhatsappTemplateCatalogEntry;

function makeStore(existing: WhatsappTemplateCatalogEntry | null = null) {
  return {
    findAll: vi.fn(async () => [saved]),
    findById: vi.fn(async () => existing),
    findByKeyAndLanguage: vi.fn(async () => null),
    findByMetaNameAndLanguage: vi.fn(async () => null),
    create: vi.fn(async () => saved),
    update: vi.fn(async (_id: string, data: Partial<WhatsappTemplateCatalogEntry>) => ({ ...saved, ...data })),
    delete: vi.fn(async () => true),
  } satisfies TemplateStore;
}

function makeEditor(sync: Partial<WhatsappTemplateSyncService>) {
  return new WhatsappTemplateEditorService(sync as WhatsappTemplateSyncService, {} as WhatsappTemplateMediaService);
}

const scopeWith = (store: TemplateStore): TemplateScope => ({ store, credentials, mediaScope: "platform" });

describe("WhatsappTemplateEditorService", () => {
  it("crea en la base y en Meta", async () => {
    const store = makeStore();
    const status = { status: "PENDING" };
    const editor = makeEditor({ submit: vi.fn(async () => status as never) });
    const view = await editor.create(scopeWith(store), dto);
    expect(view.sync).toBe(status);
    expect(store.create).toHaveBeenCalledWith(expect.objectContaining({ key: "aviso", headerValue: null }));
  });

  it("si Meta rechaza el alta, borra la fila y propaga el error", async () => {
    const store = makeStore();
    const editor = makeEditor({
      submit: vi.fn(async () => {
        throw new WhatsappGraphApiError("Nombre repetido", 400, null);
      }),
    });
    await expect(editor.create(scopeWith(store), dto)).rejects.toThrow("Nombre repetido");
    expect(store.delete).toHaveBeenCalledWith("5");
  });

  it("rechaza una clave o nombre ya usados en el mismo idioma", async () => {
    const store = makeStore();
    store.findByKeyAndLanguage.mockResolvedValueOnce(saved as never);
    await expect(makeEditor({}).create(scopeWith(store), dto)).rejects.toBeInstanceOf(WhatsappTemplateConflictError);
  });

  it("rechaza un archivo de encabezado de otro ámbito", async () => {
    const store = makeStore();
    const withImage: CreateWhatsappTemplateDto = {
      ...dto,
      components: [{ type: "HEADER", format: "IMAGE", example: { header_handle: ["h"] } }, { type: "BODY", text: "x" }],
      headerValue: { kind: "media", storageKey: "whatsapp-templates/account-otro/1", mimeType: "image/png", fileName: "a.png" },
    };
    await expect(makeEditor({}).create(scopeWith(store), withImage)).rejects.toBeInstanceOf(WhatsappTemplateInvalidError);
    expect(store.create).not.toHaveBeenCalled();
  });

  it("al editar, valida contra la categoría guardada y va a Meta antes que a la base", async () => {
    const store = makeStore(saved);
    const resubmit = vi.fn(async () => ({ status: "PENDING" }) as never);
    const editor = makeEditor({ resubmit });
    await expect(
      editor.update(scopeWith(store), "5", { components: [{ type: "BODY", text: "Hola {{x}}" }] }),
    ).rejects.toBeInstanceOf(WhatsappTemplateInvalidError);
    expect(resubmit).not.toHaveBeenCalled();

    const view = await editor.update(scopeWith(store), "5", { components: [{ type: "BODY", text: "Nuevo" }] });
    expect(resubmit).toHaveBeenCalled();
    expect(view?.components).toEqual([{ type: "BODY", text: "Nuevo" }]);
  });

  it("no toca la base si Meta rechaza la edición o el borrado", async () => {
    const store = makeStore(saved);
    const fail = vi.fn(async () => {
      throw new WhatsappGraphApiError("No", 400, null);
    });
    const editor = makeEditor({ resubmit: fail, remove: fail });
    await expect(editor.update(scopeWith(store), "5", { components: [{ type: "BODY", text: "Otro" }] })).rejects.toThrow("No");
    await expect(editor.delete(scopeWith(store), "5")).rejects.toThrow("No");
    expect(store.update).not.toHaveBeenCalled();
    expect(store.delete).not.toHaveBeenCalled();
  });

  it("devuelve null o false si la plantilla no está en el ámbito", async () => {
    const store = makeStore(null);
    const editor = makeEditor({});
    expect(await editor.update(scopeWith(store), "9", { components: [{ type: "BODY", text: "x" }] })).toBeNull();
    expect(await editor.delete(scopeWith(store), "9")).toBe(false);
  });
});
