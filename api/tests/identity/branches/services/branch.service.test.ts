import { describe, expect, it, vi } from "vitest";
import { BranchService } from "../../../../src/identity/branches/services/branch.service.js";
import type { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import type { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import type { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import { mockEntity } from "../../../support/mock-entity.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";

function makePlanLimit() {
  return {
    withCapacity: vi.fn((_resource: string, fn: () => Promise<unknown>) => fn()),
  } as unknown as PlanLimitService;
}

function makeDao() {
  return {
    findAll: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  } as unknown as BranchDao;
}

describe("BranchService", () => {
  it("getAll limita al personal a sus sucursales y marca la principal; el owner ve todas", async () => {
    const dao = makeDao();
    const all = () => ["1", "2", "3"].map((id) => mockEntity<Branch>({ id, name: `S${id}` }));
    vi.mocked(dao.findAll).mockImplementation(() => Promise.resolve(all()));
    const service = new BranchService(dao, makePlanLimit());

    const staff = await runWithTenant("10", () => service.getAll(), {
      readIds: ["2"],
      writeIds: ["2", "3"],
      primaryId: "2",
    });
    expect(staff.map((b) => [b.id, b.isPrimary])).toEqual([
      ["2", true],
      ["3", false],
    ]);

    const owner = await runWithTenant("10", () => service.getAll());
    expect(owner.map((b) => b.id)).toEqual(["1", "2", "3"]);
  });

  it("create rejects a blank name", async () => {
    const dao = makeDao();
    const service = new BranchService(dao, makePlanLimit());

    await expect(service.create({ name: "  " })).rejects.toThrow("obligatorio");
    expect(dao.create).not.toHaveBeenCalled();
  });

  it("create trims fields and defaults isActive to true", async () => {
    const dao = makeDao();
    vi.mocked(dao.create).mockResolvedValue(mockEntity<Branch>({ id: "b-1" }));
    const service = new BranchService(dao, makePlanLimit());

    await service.create({ name: " Sucursal Centro ", address: " Calle 1 ", phone: " 555 " });

    expect(dao.create).toHaveBeenCalledWith({
      name: "Sucursal Centro",
      address: "Calle 1",
      phone: "555",
      isActive: true,
    });
  });

  it("setActive toggles isActive via the dao", async () => {
    const dao = makeDao();
    vi.mocked(dao.findById).mockResolvedValue(mockEntity<Branch>({ id: "b-1", isActive: true }));
    vi.mocked(dao.update).mockResolvedValue(mockEntity<Branch>({ id: "b-1", isActive: false }));
    const service = new BranchService(dao, makePlanLimit());

    const result = await service.setActive("b-1", false);

    expect(dao.update).toHaveBeenCalledWith("b-1", { isActive: false });
    expect(result?.isActive).toBe(false);
  });

  it("reactivar una sucursal pasa por el límite del plan; desactivarla no", async () => {
    const dao = makeDao();
    const planLimit = makePlanLimit();
    vi.mocked(dao.findById).mockResolvedValue(mockEntity<Branch>({ id: "b-1", isActive: false }));
    vi.mocked(dao.update).mockResolvedValue(mockEntity<Branch>({ id: "b-1", isActive: true }));
    const service = new BranchService(dao, planLimit);

    await service.setActive("b-1", true);
    expect(planLimit.withCapacity).toHaveBeenCalledWith("branches", expect.any(Function));

    vi.mocked(planLimit.withCapacity).mockClear();
    await service.setActive("b-1", false);
    expect(planLimit.withCapacity).not.toHaveBeenCalled();
  });

  it("seed only creates 'Sucursal principal' when the tenant has no branches yet", async () => {
    const dao = makeDao();
    vi.mocked(dao.count).mockResolvedValue(0);
    const service = new BranchService(dao, makePlanLimit());

    await service.seed({ name: "Mi Taller", address: "Av. Siempre Viva", phone: "123" });

    expect(dao.create).toHaveBeenCalledWith({
      name: "Mi Taller",
      address: "Av. Siempre Viva",
      phone: "123",
      isActive: true,
    });
  });

  it("seed is a no-op when the tenant already has branches", async () => {
    const dao = makeDao();
    vi.mocked(dao.count).mockResolvedValue(2);
    const service = new BranchService(dao, makePlanLimit());

    await service.seed({ name: "Mi Taller" });

    expect(dao.create).not.toHaveBeenCalled();
  });
});
