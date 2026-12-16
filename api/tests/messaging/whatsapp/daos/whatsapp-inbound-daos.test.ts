import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { ExcludedPhone } from "../../../../src/messaging/whatsapp/entities/excluded-phone.entity.js";
import { WhatsappSettings } from "../../../../src/messaging/whatsapp/entities/whatsapp-settings.entity.js";
import { ContactName } from "../../../../src/messaging/chats/entities/contact-name.entity.js";
import { ExcludedPhoneDao } from "../../../../src/messaging/whatsapp/daos/excluded-phone.dao.js";
import { WhatsappSettingsDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-settings.dao.js";
import { ContactNameDao } from "../../../../src/messaging/chats/daos/contact-name.dao.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";

describe("DAOs del flujo entrante de WhatsApp: aislamiento por taller", () => {
  let excludedDao: ExcludedPhoneDao;
  let settingsDao: WhatsappSettingsDao;
  let contactDao: ContactNameDao;
  const base = Date.now();
  const tenantA = `${base}1`;
  const tenantB = `${base}2`;
  const phone = `52155${String(base).slice(-8)}`;

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource, tenantA, tenantB);
    excludedDao = new ExcludedPhoneDao(AppDataSource.getRepository(ExcludedPhone));
    settingsDao = new WhatsappSettingsDao(AppDataSource.getRepository(WhatsappSettings));
    contactDao = new ContactNameDao(AppDataSource.getRepository(ContactName));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("un teléfono excluido por un taller no queda excluido para otro", async () => {
    await AppDataSource.getRepository(ExcludedPhone).insert({ tenantId: tenantA, phone });

    expect(await runWithTenant(tenantA, () => excludedDao.isExcluded(phone))).toBe(true);
    expect(await runWithTenant(tenantB, () => excludedDao.isExcluded(phone))).toBe(false);
  });

  it("cada taller tiene su propia configuración y getOrCreate no duplica la fila", async () => {
    await AppDataSource.getRepository(WhatsappSettings).insert({ tenantId: tenantA, aiRepliesEnabled: false });

    expect((await runWithTenant(tenantA, () => settingsDao.getOrCreate())).aiRepliesEnabled).toBe(false);
    expect((await runWithTenant(tenantB, () => settingsDao.getOrCreate())).aiRepliesEnabled).toBe(true);
    await runWithTenant(tenantB, () => Promise.all([settingsDao.getOrCreate(), settingsDao.getOrCreate()]));
    expect(await AppDataSource.getRepository(WhatsappSettings).countBy({ tenantId: tenantB })).toBe(1);
  });

  it("el nombre de un contacto solo lo ve el taller que lo guardó", async () => {
    await runWithTenant(tenantA, () => contactDao.saveName(phone, "Ana"));
    await runWithTenant(tenantA, () => contactDao.saveName(phone, "Ana López"));

    expect(await runWithTenant(tenantA, () => contactDao.findName(phone))).toBe("Ana López");
    expect(await runWithTenant(tenantB, () => contactDao.findName(phone))).toBeNull();
    expect((await runWithTenant(tenantB, () => contactDao.findAll())).map((c) => c.phone)).not.toContain(phone);
  });
});
