import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { WhatsappTemplateCatalogEntry } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-catalog-entry.entity.js";
import { WhatsappTemplateUsage } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-usage.entity.js";
import { WhatsappTemplateStatus } from "../../../../src/messaging/whatsapp/entities/whatsapp-template-status.entity.js";
import { WhatsappTenantTemplateDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-tenant-template.dao.js";
import { WhatsappPlatformTemplateDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-platform-template.dao.js";
import { WhatsappTemplateUsageDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-template-usage.dao.js";
import { WhatsappTemplateStatusDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-template-status.dao.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import type { TemplateComponent } from "../../../../src/messaging/whatsapp/types/whatsapp-template.types.js";

const components: TemplateComponent[] = [{ type: "BODY", text: "Hola" }];

describe("DAOs de plantillas de WhatsApp: aislamiento por taller", () => {
  let tenantDao: WhatsappTenantTemplateDao;
  let platformDao: WhatsappPlatformTemplateDao;
  let usageDao: WhatsappTemplateUsageDao;
  let statusDao: WhatsappTemplateStatusDao;
  const base = Date.now();
  const tenantA = `${base}1`;
  const tenantB = `${base}2`;
  const platformIds: string[] = [];

  const entry = (key: string) => ({ key, metaName: key, category: "UTILITY" as const, language: "es_MX", components, headerValue: null });

  beforeAll(async () => {
    await AppDataSource.initialize();
    const entries = AppDataSource.getRepository(WhatsappTemplateCatalogEntry);
    tenantDao = new WhatsappTenantTemplateDao(entries);
    platformDao = new WhatsappPlatformTemplateDao(entries);
    usageDao = new WhatsappTemplateUsageDao(AppDataSource.getRepository(WhatsappTemplateUsage));
    statusDao = new WhatsappTemplateStatusDao(AppDataSource.getRepository(WhatsappTemplateStatus));
  });

  afterAll(async () => {
    for (const id of platformIds) await platformDao.delete(id);
    await AppDataSource.destroy();
  });

  it("un taller solo ve, edita y borra sus propias plantillas", async () => {
    const own = await runWithTenant(tenantA, () => tenantDao.create(entry(`solo_a_${base}`)));
    await runWithTenant(tenantB, () => tenantDao.create(entry(`solo_b_${base}`)));

    const keysA = (await runWithTenant(tenantA, () => tenantDao.findAll())).map((e) => e.key);
    const keysB = (await runWithTenant(tenantB, () => tenantDao.findAll())).map((e) => e.key);
    expect(keysA).toEqual([`solo_a_${base}`]);
    expect(keysB).toEqual([`solo_b_${base}`]);

    expect(await runWithTenant(tenantB, () => tenantDao.findById(own.id))).toBeNull();
    expect(await runWithTenant(tenantB, () => tenantDao.update(own.id, { components: [] }))).toBeNull();
    expect(await runWithTenant(tenantB, () => tenantDao.delete(own.id))).toBe(false);
    expect((await runWithTenant(tenantA, () => tenantDao.findById(own.id)))?.components).toEqual(components);
  });

  it("el Dao de plataforma nunca devuelve una plantilla de taller, ni al revés", async () => {
    const platform = await platformDao.create(entry(`plat_${base}`));
    platformIds.push(platform.id);
    const own = await runWithTenant(tenantA, () => tenantDao.create(entry(`propia_${base}`)));

    expect(await platformDao.findById(own.id)).toBeNull();
    expect((await platformDao.findAll()).map((e) => e.id)).not.toContain(own.id);
    expect(await runWithTenant(tenantA, () => tenantDao.findById(platform.id))).toBeNull();
    expect(await platformDao.findByIds([platform.id, own.id])).toHaveLength(1);
  });

  it("findImportedFromIds solo mira las copias del taller actual", async () => {
    const platform = await platformDao.create(entry(`importable_${base}`));
    platformIds.push(platform.id);
    await runWithTenant(tenantA, () => tenantDao.create({ ...entry(`importable_${base}`), importedFromId: platform.id }));

    expect(await runWithTenant(tenantA, () => tenantDao.findImportedFromIds([platform.id]))).toEqual([platform.id]);
    expect(await runWithTenant(tenantB, () => tenantDao.findImportedFromIds([platform.id]))).toEqual([]);
  });

  it("los usos por evento son de cada taller", async () => {
    const platform = await platformDao.create(entry(`uso_${base}`));
    platformIds.push(platform.id);
    const event = `evento_${base}`;

    await runWithTenant(tenantA, () => usageDao.upsertForTrigger(event, platform.id, true));
    await runWithTenant(tenantA, () => usageDao.upsertForTrigger(event, platform.id, false));

    const usageA = await runWithTenant(tenantA, () => usageDao.findByTrigger(event));
    expect(usageA?.enabled).toBe(false);
    expect(await runWithTenant(tenantB, () => usageDao.findByTrigger(event))).toBeNull();
    expect(await runWithTenant(tenantB, () => usageDao.deleteByTrigger(event))).toBe(false);
    expect(await runWithTenant(tenantA, () => usageDao.findAllForTenant())).toHaveLength(1);
  });

  it("el estado se guarda una vez por WABA y plantilla", async () => {
    const platform = await platformDao.create(entry(`estado_${base}`));
    platformIds.push(platform.id);
    const waba = `waba_${base}`;

    await statusDao.upsert(waba, platform.id, { status: "PENDING", metaTemplateId: `meta_${base}` });
    await statusDao.upsert(waba, platform.id, { status: "APPROVED" });

    const found = await statusDao.findByMetaTemplateId(waba, `meta_${base}`);
    expect(found?.status).toBe("APPROVED");
    expect(await statusDao.findByMetaTemplateId(`otra_${waba}`, `meta_${base}`)).toBeNull();
    expect(await statusDao.findForEntries(waba, [platform.id])).toHaveLength(1);
  });
});
