import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../src/core/config/data-source.js";
import { runWithTenant } from "../../../src/core/tenancy/tenant-context.js";
import { InventoryItem } from "../../../src/commerce/inventory/entities/inventory-item.entity.js";
import { InventoryItemDao } from "../../../src/commerce/inventory/daos/inventory-item.dao.js";

describe("TenantScopedDao.findByIds", () => {
  let dao: InventoryItemDao;
  const base = Date.now();
  const tenantA = `${base}91`;
  const tenantB = `${base}92`;
  let ownA: InventoryItem[];
  let ownB: InventoryItem;

  const item = (tenantId: string, name: string) => ({
    tenantId,
    localId: "1",
    name,
    kind: "part" as const,
    costPrice: "1.00",
    salePrice: "2.00",
    quantityOnHand: 1,
    minStock: 0,
  });

  beforeAll(async () => {
    await AppDataSource.initialize();
    dao = new InventoryItemDao(AppDataSource.getRepository(InventoryItem));
    const saved = await AppDataSource.getRepository(InventoryItem).save([
      item(tenantA, "Pantalla"),
      item(tenantA, "Batería"),
      item(tenantB, "Ajeno"),
    ]);
    ownA = saved.slice(0, 2);
    ownB = saved[2]!;
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("returns the current tenant's rows keyed by id, deduplicating repeated ids", async () => {
    const ids = [ownA[0]!.id, ownA[1]!.id, ownA[0]!.id];

    const found = await runWithTenant(tenantA, () => dao.findByIds(ids));

    expect(found.size).toBe(2);
    expect(found.get(String(ownA[0]!.id))?.name).toBe("Pantalla");
    expect(found.get(String(ownA[1]!.id))?.name).toBe("Batería");
  });

  it("never returns a row that belongs to another tenant", async () => {
    const fromA = await runWithTenant(tenantA, () => dao.findByIds([ownA[0]!.id, ownB.id]));
    const fromB = await runWithTenant(tenantB, () => dao.findByIds(ownA.map((i) => i.id)));

    expect([...fromA.keys()]).toEqual([String(ownA[0]!.id)]);
    expect(fromB.size).toBe(0);
  });

  it("returns an empty map without querying when there are no ids", async () => {
    const found = await runWithTenant(tenantA, () => dao.findByIds([]));

    expect(found.size).toBe(0);
  });
});
