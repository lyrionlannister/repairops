import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { BillingInbox } from "../../../../src/app_platform/billing/entities/billing-inbox.entity.js";
import { BillingInboxDao } from "../../../../src/app_platform/billing/daos/billing-inbox.dao.js";

describe("BillingInboxDao.claim", () => {
  let dao: BillingInboxDao;
  const messageId = randomUUID();

  beforeAll(async () => {
    await AppDataSource.initialize();
    dao = new BillingInboxDao(AppDataSource.getRepository(BillingInbox));
  });

  afterAll(async () => {
    await AppDataSource.query(`DELETE FROM "billing_inbox" WHERE "message_id" = $1`, [messageId]);
    await AppDataSource.destroy();
  });

  it("devuelve true la primera vez y false al repetir el mensaje", async () => {
    expect(await dao.claim(messageId, "payments", "charge.approved")).toBe(true);
    expect(await dao.claim(messageId, "payments", "charge.approved")).toBe(false);
  });
});
