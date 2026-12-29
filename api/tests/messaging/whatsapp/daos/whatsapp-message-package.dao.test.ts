import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { WhatsappMessagePackage } from "../../../../src/messaging/whatsapp/entities/whatsapp-message-package.entity.js";
import { WhatsappMessagePackageDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-message-package.dao.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";

// Integration test against a real Postgres -- mismo patrón que quote.dao.test.ts.
describe("WhatsappMessagePackageDao tenant isolation", () => {
  let dao: WhatsappMessagePackageDao;
  const base = Date.now();
  const tenantA = `${base}1`;
  const tenantB = `${base}2`;

  beforeAll(async () => {
    await AppDataSource.initialize();
    dao = new WhatsappMessagePackageDao(AppDataSource.getRepository(WhatsappMessagePackage));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("sumGrantedSince only cuenta los paquetes del tenant actual", async () => {
    await runWithTenant(tenantA, () =>
      dao.create({
        chargeId: randomUUID(),
        messagesGranted: 500,
        amountPaid: "230.84",
      }),
    );
    await runWithTenant(tenantB, () =>
      dao.create({
        chargeId: randomUUID(),
        messagesGranted: 1000,
        amountPaid: "404.84",
      }),
    );

    const since = new Date(0);
    const totalA = await runWithTenant(tenantA, () => dao.sumGrantedSince(since));
    const totalB = await runWithTenant(tenantB, () => dao.sumGrantedSince(since));

    expect(totalA).toBe(500);
    expect(totalB).toBe(1000);
  });

  it("un cobro no acredita dos paquetes", async () => {
    const payload = { chargeId: randomUUID(), messagesGranted: 2500, amountPaid: "926.84" };

    await runWithTenant(tenantA, () => dao.create(payload));
    await expect(runWithTenant(tenantA, () => dao.create(payload))).rejects.toMatchObject({
      code: "23505",
    });

    const since = new Date(0);
    const total = await runWithTenant(tenantA, () => dao.sumGrantedSince(since));
    expect(total).toBe(500 + 2500);
  });
});
