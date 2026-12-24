import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Local } from "../../../../src/app_platform/local/entities/local.entity.js";
import { LocalDao } from "../../../../src/app_platform/local/daos/local.dao.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";

// Integration test: requires a reachable Postgres (same DB_* env vars the app
// uses). Proves the fix for the control-number race — see
// consumeControlNumber() in local.dao.ts.
describe("LocalDao.consumeControlNumber", () => {
  let dao: LocalDao;
  // Tenant_id es bigint, no FK real: un numerico aleatorio por corrida basta
  // para aislar este test de cualquier dato real y de otras corridas (el
  // local_config de un tenant es un singleton).
  const tenantId = `${Date.now()}${Math.floor(Math.random() * 1000)}`;

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource, tenantId);
    dao = new LocalDao(AppDataSource.getRepository(Local));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("never hands out the same control number twice to concurrent callers", async () => {
    const results = await runWithTenant(tenantId, () =>
      Promise.all([
        dao.consume("control"),
        dao.consume("control"),
        dao.consume("control"),
        dao.consume("control"),
        dao.consume("control"),
      ]),
    );

    expect(new Set(results).size).toBe(results.length);
  });

  it("gives the folio back when the document's transaction rolls back", async () => {
    await runWithTenant(tenantId, async () => {
      const before = await dao.consume("sale");
      await expect(
        AppDataSource.transaction(async (manager) => {
          await dao.consume("sale", manager);
          throw new Error("venta fallida");
        }),
      ).rejects.toThrow("venta fallida");
      expect(await dao.consume("sale")).toBe(before + 1);
    });
  });
});

describe("LocalDao.findOrCreate", () => {
  let dao: LocalDao;
  const tenantA = `${Date.now()}${Math.floor(Math.random() * 1000)}1`;
  const tenantB = `${Date.now()}${Math.floor(Math.random() * 1000)}2`;

  const rowVersion = async (tenantId: string): Promise<string> => {
    const rows: Array<{ xmin: string }> = await AppDataSource.query(
      `SELECT xmin::text AS xmin FROM local_config WHERE tenant_id = $1`,
      [tenantId],
    );
    return rows[0].xmin;
  };

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource, tenantA);
    await ensureFixtureTenant(AppDataSource, tenantB);
    dao = new LocalDao(AppDataSource.getRepository(Local));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("creates the config once and then reads it without rewriting the row", async () => {
    const created = await runWithTenant(tenantA, () => dao.findOrCreate());
    const version = await rowVersion(tenantA);
    const again = await runWithTenant(tenantA, () => dao.findOrCreate());
    expect(again.id).toBe(created.id);
    expect(await rowVersion(tenantA)).toBe(version);
  });

  it("creates a single row when concurrent callers find none", async () => {
    const rows = await runWithTenant(tenantB, () =>
      Promise.all([dao.findOrCreate(), dao.findOrCreate(), dao.findOrCreate()]),
    );
    expect(new Set(rows.map((row) => row.id)).size).toBe(1);
  });

  it("only returns the config of the current tenant", async () => {
    const a = await runWithTenant(tenantA, () => dao.findOrCreate());
    const b = await runWithTenant(tenantB, () => dao.findOrCreate());
    expect(a.id).not.toBe(b.id);
    expect(String(a.tenantId)).toBe(tenantA);
    expect(String(b.tenantId)).toBe(tenantB);
  });
});
