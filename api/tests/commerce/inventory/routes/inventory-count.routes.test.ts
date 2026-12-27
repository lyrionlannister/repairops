import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Local } from "../../../../src/app_platform/local/entities/local.entity.js";
import { LocalDao } from "../../../../src/app_platform/local/daos/local.dao.js";
import { LocalService } from "../../../../src/app_platform/local/services/local.service.js";
import { InventoryItem } from "../../../../src/commerce/inventory/entities/inventory-item.entity.js";
import { InventoryItemDao } from "../../../../src/commerce/inventory/daos/inventory-item.dao.js";
import { InventoryMovement } from "../../../../src/commerce/inventory/entities/inventory-movement.entity.js";
import { InventoryMovementDao } from "../../../../src/commerce/inventory/daos/inventory-movement.dao.js";
import { InventoryReservation } from "../../../../src/commerce/inventory/entities/inventory-reservation.entity.js";
import { InventoryReservationDao } from "../../../../src/commerce/inventory/daos/inventory-reservation.dao.js";
import { InventoryService } from "../../../../src/commerce/inventory/services/inventory.service.js";
import { InventoryCount } from "../../../../src/commerce/inventory/entities/inventory-count.entity.js";
import { InventoryCountDao } from "../../../../src/commerce/inventory/daos/inventory-count.dao.js";
import { InventoryCountItem } from "../../../../src/commerce/inventory/entities/inventory-count-item.entity.js";
import { InventoryCountItemDao } from "../../../../src/commerce/inventory/daos/inventory-count-item.dao.js";
import { InventoryCountService } from "../../../../src/commerce/inventory/services/inventory-count.service.js";
import { InventoryCountController } from "../../../../src/commerce/inventory/controllers/inventory-count.controller.js";
import { createInventoryCountRouter } from "../../../../src/commerce/inventory/routes/inventory-count.routes.js";
import { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import { BranchAccessService } from "../../../../src/identity/branches/services/branch-access.service.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { toPublicIds } from "../../../../src/core/http/public-id/public-id-response.js";
import { replayMovementOriginBackfill } from "../../../support/movement-origin.js";
import { setupStaff } from "../../../support/staff.js";

describe("inventory count routes: retomar el conteo abierto", () => {
  let app: express.Express;
  let inventoryService: InventoryService;
  let branchDao: BranchDao;
  const tenantId = `${Date.now()}8`;
  const otherTenantId = `${Date.now()}9`;
  let staff: Awaited<ReturnType<typeof setupStaff>>;
  let otherStaff: Awaited<ReturnType<typeof setupStaff>>;

  const as = (token: string) => ({
    get: (path: string) => request(app).get(path).set("Authorization", `Bearer ${token}`),
    post: (path: string) => request(app).post(path).set("Authorization", `Bearer ${token}`),
    patch: (path: string) => request(app).patch(path).set("Authorization", `Bearer ${token}`),
  });
  const openPath = (branchPublicId: string) => `/inventory/counts/open?branchId=${branchPublicId}`;

  beforeAll(async () => {
    await AppDataSource.initialize();
    staff = await setupStaff(AppDataSource, tenantId, ["owner", "cashier", "technician"]);
    await AppDataSource.query(
      `INSERT INTO role_permissions (role_id, permission)
       SELECT id, 'inventory.count' FROM roles WHERE public_id = $1`,
      [staff.rolePublicIds["cashier"]],
    );
    otherStaff = await setupStaff(AppDataSource, otherTenantId, ["owner"]);

    const itemDao = new InventoryItemDao(AppDataSource.getRepository(InventoryItem));
    branchDao = new BranchDao(AppDataSource.getRepository(Branch));
    inventoryService = new InventoryService(
      itemDao,
      new InventoryMovementDao(AppDataSource.getRepository(InventoryMovement)),
      new InventoryReservationDao(AppDataSource.getRepository(InventoryReservation)),
    );
    const service = new InventoryCountService(
      new InventoryCountDao(AppDataSource.getRepository(InventoryCount)),
      new InventoryCountItemDao(AppDataSource.getRepository(InventoryCountItem)),
      branchDao,
      itemDao,
      inventoryService,
      new LocalService(new LocalDao(AppDataSource.getRepository(Local))),
    );
    app = express();
    app.use(express.json());
    app.use(
      "/inventory/counts",
      createInventoryCountRouter(
        new InventoryCountController(service, new BranchAccessService(branchDao)),
      ),
    );
    await runWithTenant(tenantId, async () => {
      for (const sku of ["RES-A", "RES-B", "RES-C"]) {
        await inventoryService.create({
          localId: staff.branchId,
          name: sku,
          sku,
          kind: "accessory",
          costPrice: 5,
          salePrice: 10,
          minStock: 0,
        });
      }
    });
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("returns null, then the open count with its captured lines in stable order, then null once closed", async () => {
    const owner = as(staff.tokens["owner"]);
    const before = await owner.get(openPath(staff.branchPublicId));
    expect(before.status).toBe(200);
    expect(before.body).toBeNull();

    const created = await owner.post("/inventory/counts").send({ branchId: staff.branchPublicId });
    expect(created.status).toBe(201);

    const resumed = await owner.get(openPath(staff.branchPublicId));
    expect(resumed.status).toBe(200);
    expect(resumed.body).toMatchObject({
      id: created.body.id,
      countNumber: created.body.countNumber,
      status: "open",
    });
    expect(resumed.body.id).toMatch(/^[0-9a-f-]{36}$/);

    const path = `/inventory/counts/${resumed.body.id}`;
    const lines = (await owner.get(path)).body.items as Array<{ id: string }>;
    expect(lines).toHaveLength(3);
    await owner.patch(`${path}/items/${lines[0].id}`).send({ countedQuantity: 0 });

    const reloaded = (await owner.get(path)).body.items as Array<{
      id: string;
      countedQuantity: number | null;
    }>;
    expect(reloaded.map((line) => line.id)).toEqual(lines.map((line) => line.id));
    expect(reloaded.map((line) => line.countedQuantity)).toEqual([0, null, null]);

    expect((await owner.post(`${path}/close`)).status).toBe(200);
    expect((await owner.get(openPath(staff.branchPublicId))).body).toBeNull();
  });

  it("requires a branch when the owner sends none", async () => {
    const res = await as(staff.tokens["owner"]).get("/inventory/counts/open");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Se requiere la sucursal");
  });

  it("rejects a role without inventory.count and a request without session", async () => {
    const denied = await as(staff.tokens["technician"]).get(openPath(staff.branchPublicId));
    expect(denied.status).toBe(403);
    expect((await request(app).get(openPath(staff.branchPublicId))).status).toBe(401);
  });

  it("does not reveal another branch to staff nor another tenant's branch to an owner", async () => {
    const foreignBranch = await runWithTenant(tenantId, () => branchDao.create({ name: "Ajena" }));
    const cashier = as(staff.tokens["cashier"]);
    expect((await cashier.get(openPath(staff.branchPublicId))).status).toBe(200);
    expect((await cashier.get(openPath(foreignBranch.publicId))).status).toBe(403);

    const tenantRes = await as(otherStaff.tokens["owner"]).get(openPath(staff.branchPublicId));
    expect(tenantRes.status).toBe(404);
  });

  describe("public id y alcance por sucursal en todo el flujo", () => {
    const INTERNAL = /^\d+$/;
    const idValues = (value: unknown): string[] =>
      Object.entries((value ?? {}) as Record<string, unknown>).flatMap(([key, child]) =>
        child !== null && typeof child === "object"
          ? idValues(child)
          : /(^id|Id|Ids|^\d+)$/.test(key) && child !== null
            ? [String(child)]
            : [],
      );

    const createItem = (localId: string, sku: string) =>
      runWithTenant(tenantId, () =>
        inventoryService.create({
          localId,
          name: sku,
          sku,
          kind: "accessory",
          costPrice: 5,
          salePrice: 10,
          minStock: 0,
        }),
      );

    it("never exposes nor accepts internal ids, from opening to the resulting movement", async () => {
      const owner = as(staff.tokens["owner"]);
      const branch = await runWithTenant(tenantId, () => branchDao.create({ name: "Publica" }));
      const item = await createItem(branch.id, "PUB-A");

      expect((await owner.post("/inventory/counts").send({ branchId: branch.id })).status).toBe(404);
      const created = await owner.post("/inventory/counts").send({ branchId: branch.publicId });
      expect(created.body.branchId).toBe(branch.publicId);
      expect(created.body.openedByEmployeeId).toBe(staff.userPublicIds["owner"]);
      const path = `/inventory/counts/${created.body.id}`;
      const detail = await owner.get(path);
      const [line] = detail.body.items;
      expect(line.inventoryItemId).toBe(item.publicId);

      const internal = await AppDataSource.getRepository(InventoryCount).findOneByOrFail({
        publicId: created.body.id,
      });
      expect((await owner.get(`/inventory/counts/${internal.id}`)).status).toBe(404);

      const patched = await owner.patch(`${path}/items/${line.id}`).send({ countedQuantity: 4 });
      expect(patched.body.id).toBe(line.id);
      const blocked = await owner.post(`${path}/close`);
      expect(blocked.status).toBe(400);
      expect(blocked.body.missingReasonItemIds).toEqual([line.id]);

      await owner.patch(`${path}/items/${line.id}`).send({ countedQuantity: 4, reason: "Sobrante" });
      const closed = await owner.post(`${path}/close`);
      expect(closed.status).toBe(200);
      const after = await owner.get(path);

      for (const res of [created, detail, patched, blocked, closed, after]) {
        const ids = idValues(res.body);
        expect(ids.length).toBeGreaterThan(0);
        expect(ids.filter((id) => INTERNAL.test(id))).toEqual([]);
      }

      const [movement] = await runWithTenant(tenantId, () => inventoryService.getMovements(item.id));
      expect(movement.publicId).toBe(after.body.items[0].appliedMovementId);
      expect(await toPublicIds(movement)).toMatchObject({
        relatedEntityType: "count",
        relatedEntityId: created.body.id,
      });
      const { legacy, fixed } = await replayMovementOriginBackfill(movement.id);
      expect(legacy).not.toBe(internal.id);
      expect(fixed).toBe(internal.id);
    });

    it("lets staff work only on the counts of their own branch", async () => {
      const owner = as(staff.tokens["owner"]);
      const cashier = as(staff.tokens["cashier"]);
      const foreign = await runWithTenant(tenantId, () => branchDao.create({ name: "Otra" }));
      const item = await createItem(foreign.id, "BR-A");

      const denied = await cashier.post("/inventory/counts").send({ branchId: foreign.publicId });
      expect(denied.status).toBe(403);

      const created = await owner.post("/inventory/counts").send({ branchId: foreign.publicId });
      const path = `/inventory/counts/${created.body.id}`;
      const [line] = (await owner.get(path)).body.items;
      await owner.patch(`${path}/items/${line.id}`).send({ countedQuantity: 9, reason: "Alta" });

      expect((await cashier.get(path)).status).toBe(404);
      const write = await cashier.patch(`${path}/items/${line.id}`).send({ countedQuantity: 1 });
      expect(write.status).toBe(404);
      expect((await cashier.post(`${path}/close`)).status).toBe(404);

      const intact = await owner.get(path);
      expect(intact.body.status).toBe("open");
      expect(intact.body.items[0].countedQuantity).toBe(9);
      const stock = await runWithTenant(tenantId, () => inventoryService.getById(item.id));
      expect(stock?.quantityOnHand).toBe(0);

      const own = await cashier.post("/inventory/counts").send({ branchId: staff.branchPublicId });
      expect(own.status).toBe(201);
      const ownPath = `/inventory/counts/${own.body.id}`;
      expect((await cashier.get(ownPath)).body.items).toHaveLength(3);

      const crossed = await cashier.patch(`${ownPath}/items/${line.id}`).send({ countedQuantity: 1 });
      expect(crossed.status).toBe(404);
      expect((await cashier.post(`${ownPath}/close`)).status).toBe(200);
    });

    it("answers 404 to another tenant on every count route", async () => {
      const owner = as(staff.tokens["owner"]);
      const other = as(otherStaff.tokens["owner"]);
      const created = await owner.post("/inventory/counts").send({ branchId: staff.branchPublicId });
      const path = `/inventory/counts/${created.body.id}`;
      const [line] = (await owner.get(path)).body.items;

      const attempts = await Promise.all([
        other.get(path),
        other.patch(`${path}/items/${line.id}`).send({ countedQuantity: 1 }),
        other.post(`${path}/close`),
        other.post("/inventory/counts").send({ branchId: staff.branchPublicId }),
      ]);
      expect(attempts.map((res) => res.status)).toEqual([404, 404, 404, 404]);
    });
  });
});
