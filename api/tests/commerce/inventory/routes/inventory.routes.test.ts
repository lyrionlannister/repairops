import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { InventoryController } from "../../../../src/commerce/inventory/controllers/inventory.controller.js";
import { InventoryItemDao } from "../../../../src/commerce/inventory/daos/inventory-item.dao.js";
import { InventoryMovementDao } from "../../../../src/commerce/inventory/daos/inventory-movement.dao.js";
import { InventoryReservationDao } from "../../../../src/commerce/inventory/daos/inventory-reservation.dao.js";
import { InventoryTransferDao } from "../../../../src/commerce/inventory/daos/inventory-transfer.dao.js";
import { InventoryItem } from "../../../../src/commerce/inventory/entities/inventory-item.entity.js";
import { InventoryMovement } from "../../../../src/commerce/inventory/entities/inventory-movement.entity.js";
import { InventoryReservation } from "../../../../src/commerce/inventory/entities/inventory-reservation.entity.js";
import { InventoryTransfer } from "../../../../src/commerce/inventory/entities/inventory-transfer.entity.js";
import { createInventoryRouter } from "../../../../src/commerce/inventory/routes/inventory.routes.js";
import { InventoryService } from "../../../../src/commerce/inventory/services/inventory.service.js";
import { InventoryTransferService } from "../../../../src/commerce/inventory/services/inventory-transfer.service.js";
import type { LayawayService } from "../../../../src/commerce/customers/services/layaway.service.js";
import { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import { BranchAccessService } from "../../../../src/identity/branches/services/branch-access.service.js";
import { setupStaff } from "../../../support/staff.js";

describe("inventory routes: alcance por sucursal y taller", () => {
  let app: express.Express;
  let inventory: InventoryService;
  let transfers: InventoryTransferService;
  let staff: Awaited<ReturnType<typeof setupStaff>>;
  let otherStaff: Awaited<ReturnType<typeof setupStaff>>;
  let foreignBranch: Branch;
  let ownItem: InventoryItem;
  let foreignItem: InventoryItem;
  const tenantId = `${Date.now()}5`;
  const otherTenantId = `${Date.now()}6`;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(path).set("Authorization", `Bearer ${token}`),
    post: (path: string) => request(app).post(path).set("Authorization", `Bearer ${token}`),
  });
  const stockOf = async (id: string) =>
    (await AppDataSource.getRepository(InventoryItem).findOneByOrFail({ id })).quantityOnHand;
  const CSV = "nombre,sku,tipo,costo,precio,cantidad\nFunda,IMP-1,accesorio,5,10,2\n";
  const importInto = (token: string, branchPublicId: string) =>
    as(token)
      .post(`/inventory/import?localId=${branchPublicId}`)
      .set("Content-Type", "text/csv")
      .send(Buffer.from(CSV));

  beforeAll(async () => {
    await AppDataSource.initialize();
    staff = await setupStaff(AppDataSource, tenantId, ["owner", "cashier"]);
    otherStaff = await setupStaff(AppDataSource, otherTenantId, ["owner"]);
    await AppDataSource.query(
      `INSERT INTO role_permissions (role_id, permission)
       SELECT id, unnest(ARRAY['inventory.adjust','inventory.manage']) FROM roles WHERE public_id = $1`,
      [staff.rolePublicIds["cashier"]],
    );
    const itemDao = new InventoryItemDao(AppDataSource.getRepository(InventoryItem));
    const branchDao = new BranchDao(AppDataSource.getRepository(Branch));
    inventory = new InventoryService(
      itemDao,
      new InventoryMovementDao(AppDataSource.getRepository(InventoryMovement)),
      new InventoryReservationDao(AppDataSource.getRepository(InventoryReservation)),
    );
    transfers = new InventoryTransferService(
      new InventoryTransferDao(AppDataSource.getRepository(InventoryTransfer)),
      itemDao,
      inventory,
    );
    const controller = new InventoryController(inventory, new BranchAccessService(branchDao), {
      expireAllDue: async () => {},
    } as unknown as LayawayService);
    app = express();
    app.use(express.json());
    app.use("/inventory", createInventoryRouter(controller));

    await runWithTenant(tenantId, async () => {
      foreignBranch = await branchDao.create({ name: "Ajena" });
      const make = (localId: string, sku: string) =>
        inventory.create({ localId, name: sku, sku, kind: "accessory", costPrice: 5, salePrice: 10 });
      ownItem = await make(staff.branchId, "OWN");
      foreignItem = await make(foreignBranch.id, "FOREIGN");
      for (const item of [ownItem, foreignItem]) {
        await inventory.registerMovement({ inventoryItemId: item.id, type: "in", quantity: 5 });
      }
    });
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("el personal mueve existencias solo en su sucursal", async () => {
    const cashier = as(staff.tokens["cashier"]);
    const body = { type: "in", quantity: 3 };

    expect((await cashier.post(`/inventory/${ownItem.publicId}/movements`).send(body)).status).toBe(201);
    expect((await cashier.post(`/inventory/${foreignItem.publicId}/movements`).send(body)).status).toBe(404);
    expect(await stockOf(ownItem.id)).toBe(8);
    expect(await stockOf(foreignItem.id)).toBe(5);
  });

  it("el historial de otra sucursal responde 404, con y sin página", async () => {
    const cashier = as(staff.tokens["cashier"]);
    for (const suffix of ["", "?page=1"]) {
      expect((await cashier.get(`/inventory/${ownItem.publicId}/movements${suffix}`)).status).toBe(200);
      expect((await cashier.get(`/inventory/${foreignItem.publicId}/movements${suffix}`)).status).toBe(404);
    }
  });

  it("importa solo a una sucursal permitida", async () => {
    expect((await importInto(staff.tokens["cashier"], foreignBranch.publicId)).status).toBe(403);
    expect(await AppDataSource.getRepository(InventoryItem).countBy({ tenantId, sku: "IMP-1" })).toBe(0);
    const own = await importInto(staff.tokens["cashier"], staff.branchPublicId);
    expect(own.body).toEqual({ imported: 1 });
  });

  it("otro taller no lee, mueve ni importa", async () => {
    const other = as(otherStaff.tokens["owner"]);
    const path = `/inventory/${ownItem.publicId}/movements`;
    expect((await other.get(path)).status).toBe(404);
    expect((await other.post(path).send({ type: "in", quantity: 1 })).status).toBe(404);
    expect((await importInto(otherStaff.tokens["owner"], staff.branchPublicId)).status).toBe(404);
  });

  it("el personal ve solo los traspasos que tocan su sucursal", async () => {
    const third = await runWithTenant(tenantId, async () => {
      const branch = await new BranchDao(AppDataSource.getRepository(Branch)).create({ name: "Tercera" });
      return inventory.create({
        localId: branch.id,
        name: "THIRD",
        sku: "THIRD",
        kind: "accessory",
        costPrice: 5,
        salePrice: 10,
      });
    });
    const move = (fromInventoryItemId: string, toInventoryItemId: string) =>
      runWithTenant(tenantId, () => transfers.create({ fromInventoryItemId, toInventoryItemId, quantity: 1 }));
    const mine = await move(foreignItem.id, ownItem.id);
    await move(foreignItem.id, third.id);

    const scope = { readIds: [staff.branchId], writeIds: [staff.branchId], primaryId: staff.branchId };
    const [page, all, owner] = await Promise.all([
      runWithTenant(tenantId, () => transfers.getPage({ page: 1, pageSize: 10 }), scope),
      runWithTenant(tenantId, () => transfers.getAll(), scope),
      runWithTenant(tenantId, () => transfers.getPage({ page: 1, pageSize: 10 })),
    ]);
    expect(page.items.map((row) => row.id)).toEqual([mine.id]);
    expect(page.items[0]).toMatchObject({ fromItem: { name: "FOREIGN" }, toItem: { name: "OWN" } });
    expect(all.map((row) => row.id)).toEqual([mine.id]);
    expect(owner.total).toBe(2);
  });
});
