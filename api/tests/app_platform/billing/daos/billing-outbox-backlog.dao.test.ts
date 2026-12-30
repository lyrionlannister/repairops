import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { BillingOutbox } from "../../../../src/app_platform/billing/entities/billing-outbox.entity.js";
import { BillingOutboxDao } from "../../../../src/app_platform/billing/daos/billing-outbox.dao.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";

describe("atraso del outbox", () => {
  const tenantId = `${Date.now()}71`;
  const type = `backlog.${tenantId}`;
  let dao: BillingOutboxDao;

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource, tenantId);
    dao = new BillingOutboxDao(AppDataSource.getRepository(BillingOutbox));
  });

  afterAll(async () => {
    await AppDataSource.query(`DELETE FROM billing_outbox WHERE tenant_id = $1`, [tenantId]);
    await AppDataSource.destroy();
  });

  it("cuenta por destino y tipo las fallidas y las pendientes viejas, sin contenido", async () => {
    const insert = (status: string, minutesAgo: number) =>
      AppDataSource.query(
        `INSERT INTO billing_outbox
           (tenant_id, target, type, idempotency_key, message_id, payload, request_hash, status, fecha_creacion)
         VALUES ($1, 'payments', $2, $3, $4, '{}', 'h', $5, now() - make_interval(mins => $6))`,
        [tenantId, type, randomUUID(), randomUUID(), status, minutesAgo],
      );
    await insert("failed", 0);
    await insert("pending", 20);
    await insert("pending", 30);
    await insert("pending", 1);
    await insert("sent", 60);

    const rows = await dao.countBacklogAcrossTenants(new Date(Date.now() - 15 * 60_000));
    const mine = rows.filter((row) => row.type === type);

    expect(mine).toHaveLength(2);
    expect(mine).toEqual(
      expect.arrayContaining([
        { target: "payments", type, status: "failed", count: 1 },
        { target: "payments", type, status: "pending", count: 2 },
      ]),
    );
  });
});
