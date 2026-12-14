import { describe, expect, it, vi } from "vitest";
import { WhatsappTenantTemplateService } from "../../../../src/messaging/whatsapp/services/whatsapp-tenant-template.service.js";
import { WhatsappTemplateReadOnlyError } from "../../../../src/messaging/whatsapp/errors/whatsapp-template.errors.js";
import { WhatsappGraphApiError } from "../../../../src/messaging/whatsapp/clients/graph-http.js";
import type { WhatsappTemplateCatalogEntry } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-catalog-entry.entity.js";

const credentials = { wabaId: "waba-own", phoneNumberId: "p", accessToken: "t", appId: "app" };
const platformEntry = (id: string, key: string) =>
  ({
    id,
    publicId: `pub-${id}`,
    tenantId: null,
    key,
    metaName: key,
    category: "UTILITY",
    language: "es_MX",
    components: [{ type: "BODY", text: "Hola" }],
    headerValue: null,
  }) as unknown as WhatsappTemplateCatalogEntry;

function makeService(ownedByPlatform: boolean) {
  const account = { id: "1", publicId: "acc", ownedByPlatform, wabaId: ownedByPlatform ? null : "waba-own" };
  const tenantDao = {
    findAll: vi.fn(async () => []),
    findImportedFromIds: vi.fn(async () => ["10"]),
    findByKeyAndLanguage: vi.fn(async (key: string) => (key === "choca" ? ({} as never) : null)),
    findByMetaNameAndLanguage: vi.fn(async () => null),
    create: vi.fn(async (data: Partial<WhatsappTemplateCatalogEntry>) => ({ ...data, id: `copia-${data.key}` }) as never),
  };
  const platformDao = {
    findAll: vi.fn(async () => [platformEntry("10", "ya"), platformEntry("11", "nueva")]),
    findByIds: vi.fn(async () => [platformEntry("10", "ya"), platformEntry("11", "nueva"), platformEntry("12", "choca"), platformEntry("13", "falla")]),
  };
  const sync = {
    statusesFor: vi.fn(async () => new Map()),
    submit: vi.fn(async (_c: unknown, entry: WhatsappTemplateCatalogEntry) => {
      if (entry.key === "falla") throw new WhatsappGraphApiError("Meta rechazó", 400, null);
      return { status: "PENDING" } as never;
    }),
  };
  const editor = {
    list: vi.fn(async (store: { findAll: () => Promise<WhatsappTemplateCatalogEntry[]> }) =>
      (await store.findAll()).map((entry) => ({ ...entry, sync: null })),
    ),
    create: vi.fn(),
  };
  const media = { copy: vi.fn(async (value: unknown) => value), sampleHandle: vi.fn(async () => null) };
  const service = new WhatsappTenantTemplateService(
    tenantDao as never,
    platformDao as never,
    { getOrCreateForTenant: vi.fn(async () => account) } as never,
    { forCurrentTenant: vi.fn(async () => ({ account, credentials })) } as never,
    { find: vi.fn(async () => ({ wabaId: "waba-plat" })) } as never,
    editor as never,
    sync as never,
    media as never,
  );
  return { service, tenantDao, platformDao, editor, sync };
}

describe("WhatsappTenantTemplateService", () => {
  it("un taller en la cuenta de plataforma ve las de plataforma sin poder editarlas", async () => {
    const { service } = makeService(true);
    const list = await service.list();
    expect(list.editable).toBe(false);
    expect(list.templates.map((t) => t.key)).toEqual(["ya", "nueva"]);
    await expect(service.create({} as never)).rejects.toBeInstanceOf(WhatsappTemplateReadOnlyError);
    await expect(service.update("1", {} as never)).rejects.toBeInstanceOf(WhatsappTemplateReadOnlyError);
    await expect(service.delete("1")).rejects.toBeInstanceOf(WhatsappTemplateReadOnlyError);
    await expect(service.resync()).rejects.toBeInstanceOf(WhatsappTemplateReadOnlyError);
    await expect(service.import(["11"])).rejects.toBeInstanceOf(WhatsappTemplateReadOnlyError);
  });

  it("un taller con cuenta propia edita las suyas", async () => {
    const { service, editor } = makeService(false);
    expect((await service.list()).editable).toBe(true);
    await service.create({ key: "x" } as never);
    expect(editor.create).toHaveBeenCalledWith(expect.objectContaining({ mediaScope: "account-acc", credentials }), { key: "x" });
  });

  it("importables excluye las ya importadas", async () => {
    const { service } = makeService(false);
    expect((await service.listImportable()).map((t) => t.key)).toEqual(["nueva"]);
  });

  it("importa las elegidas, salta las repetidas e informa las que Meta rechaza", async () => {
    const { service, tenantDao, sync } = makeService(false);
    const result = await service.import(["10", "11", "12", "13"]);

    expect(tenantDao.create).toHaveBeenCalledTimes(2);
    expect(tenantDao.create).toHaveBeenCalledWith(expect.objectContaining({ key: "nueva", importedFromId: "11" }));
    expect(sync.submit).toHaveBeenCalledWith(credentials, expect.objectContaining({ key: "nueva" }));
    expect(result.imported.map((t) => [t.key, t.sync])).toEqual([
      ["nueva", { status: "PENDING" }],
      ["falla", null],
    ]);
    expect(result.failed).toEqual([
      { key: "choca", language: "es_MX", error: "Ya tienes una plantilla con esa clave o nombre en ese idioma" },
      { key: "falla", language: "es_MX", error: "Meta rechazó" },
    ]);
  });
});
