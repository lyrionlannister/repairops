import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Decimal } from "decimal.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../src/core/config/data-source.js";
import { runWithTenant } from "../../../src/core/tenancy/tenant-context.js";
import { ensureFixtureBranch, ensureFixtureTenant } from "../../support/tenant-fixture.subscriber.js";
import { makeAuditLogStub, makeDiscountCapService, makeUserRoleDao } from "../../support/authz-deps.js";
import { Local } from "../../../src/app_platform/local/entities/local.entity.js";
import { LocalDao } from "../../../src/app_platform/local/daos/local.dao.js";
import { LocalService } from "../../../src/app_platform/local/services/local.service.js";
import { User } from "../../../src/identity/auth/entities/user.entity.js";
import { UserDao } from "../../../src/identity/auth/daos/user.dao.js";
import { CashMovement } from "../../../src/commerce/cash/entities/cash-movement.entity.js";
import { CashMovementDao } from "../../../src/commerce/cash/daos/cash-movement.dao.js";
import { CashSession } from "../../../src/commerce/cash/entities/cash-session.entity.js";
import { CashSessionDao } from "../../../src/commerce/cash/daos/cash-session.dao.js";
import { CashService } from "../../../src/commerce/cash/services/cash.service.js";
import { Customer } from "../../../src/commerce/customers/entities/customer.entity.js";
import { CustomerDao } from "../../../src/commerce/customers/daos/customer.dao.js";
import { CustomerPayment } from "../../../src/commerce/customers/entities/customer-payment.entity.js";
import { CustomerPaymentDao } from "../../../src/commerce/customers/daos/customer-payment.dao.js";
import { CustomerPaymentService } from "../../../src/commerce/customers/services/customer-payment.service.js";
import { Layaway } from "../../../src/commerce/customers/entities/layaway.entity.js";
import { LayawayDao } from "../../../src/commerce/customers/daos/layaway.dao.js";
import { LayawayItem } from "../../../src/commerce/customers/entities/layaway-item.entity.js";
import { LayawayItemDao } from "../../../src/commerce/customers/daos/layaway-item.dao.js";
import { LayawayService } from "../../../src/commerce/customers/services/layaway.service.js";
import { sumCreditBalance } from "../../../src/commerce/customers/utils/credit-balance.js";
import { InventoryItem } from "../../../src/commerce/inventory/entities/inventory-item.entity.js";
import { InventoryItemDao } from "../../../src/commerce/inventory/daos/inventory-item.dao.js";
import { InventoryMovement } from "../../../src/commerce/inventory/entities/inventory-movement.entity.js";
import { InventoryMovementDao } from "../../../src/commerce/inventory/daos/inventory-movement.dao.js";
import { InventoryReservation } from "../../../src/commerce/inventory/entities/inventory-reservation.entity.js";
import { InventoryReservationDao } from "../../../src/commerce/inventory/daos/inventory-reservation.dao.js";
import { InventoryReservationService } from "../../../src/commerce/inventory/services/inventory-reservation.service.js";
import { InventoryService } from "../../../src/commerce/inventory/services/inventory.service.js";
import { Sale } from "../../../src/commerce/inventory/entities/sale.entity.js";
import { SaleDao } from "../../../src/commerce/inventory/daos/sale.dao.js";
import { SaleItem } from "../../../src/commerce/inventory/entities/sale-item.entity.js";
import { SaleItemDao } from "../../../src/commerce/inventory/daos/sale-item.dao.js";
import { SaleService } from "../../../src/commerce/inventory/services/sale.service.js";
import { SalePayment } from "../../../src/commerce/payments/entities/sale-payment.entity.js";
import { SalePaymentDao } from "../../../src/commerce/payments/daos/sale-payment.dao.js";
import { PriceListItem } from "../../../src/commerce/price-list/entities/price-list-item.entity.js";
import { PriceListDao } from "../../../src/commerce/price-list/daos/price-list.dao.js";
import { buildRepairNoteServices } from "../../support/repair-note-service.js";
import type { RepairNotePaymentService } from "../../../src/commerce/repair-notes/services/repair-note-payment.service.js";
import type { RepairNoteService } from "../../../src/commerce/repair-notes/services/repair-note.service.js";
import { ServiceType } from "../../../src/commerce/service-types/entities/service-type.entity.js";
import { ServiceTypeDao } from "../../../src/commerce/service-types/daos/service-type.dao.js";

const PARALLEL = 4;

describe("operaciones de dinero repetidas en paralelo", () => {
  const tenantId = `${Date.now()}7`;
  const branchId = tenantId.slice(-14);
  const otherBranchId = `${Number(branchId) + 1}`;
  let sessionId: string;
  let cash: CashService;
  let layaways: LayawayService;
  let notes: RepairNoteService;
  let notePayments: RepairNotePaymentService;
  let payments: CustomerPaymentService;
  let sales: SaleService;
  let inventory: InventoryService;
  let customers: CustomerDao;
  let sku = 0;

  const inTenant = <T>(run: () => Promise<T>) => runWithTenant(tenantId, run);
  const race = async <T>(run: () => Promise<T>) => {
    const results = await Promise.allSettled(Array.from({ length: PARALLEL }, () => inTenant(run)));
    return {
      ok: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
      errors: results.flatMap((r) => (r.status === "rejected" ? [String(r.reason)] : [])),
    };
  };
  const movementsOf = (relatedEntityType: CashMovement["relatedEntityType"], relatedEntityId: string) =>
    AppDataSource.getRepository(CashMovement).findBy({ tenantId, relatedEntityType, relatedEntityId });
  const total = (rows: Array<{ amount: string }>) =>
    rows.reduce((sum, row) => sum.plus(row.amount), new Decimal(0)).toFixed(2);

  const makeItem = async (stock: number) => {
    const item = await inTenant(() =>
      inventory.create({
        localId: branchId,
        name: `Race ${++sku}`,
        sku: `RACE-${sku}`,
        kind: "accessory",
        costPrice: 10,
        salePrice: 100,
      }),
    );
    await inTenant(() => inventory.registerMovement({ inventoryItemId: item.id, type: "in", quantity: stock }));
    return item;
  };
  const makeCustomer = (creditLimit = 1000) =>
    inTenant(() => customers.create({ name: "Cliente", phone: randomUUID().slice(0, 12), creditLimit: String(creditLimit) }));
  const creditSale = (customerId: string, itemId: string, amount = 100) =>
    sales.create(
      {
        localId: branchId,
        cashSessionId: sessionId,
        customerId,
        payments: [{ method: "credito", amount, dueDate: "2099-12-31" }],
        items: [{ lineType: "inventory_item", referenceId: itemId, quantity: amount / 100, unitPrice: 100 }],
      },
      ["owner"],
    );
  const openLayaway = (customerId: string, itemId: string, idempotencyKey?: string) =>
    layaways.open({
      customerId,
      cashSessionId: sessionId,
      depositAmount: 40,
      depositMethod: "efectivo",
      expiresAt: "2099-12-31",
      items: [{ inventoryItemId: itemId, quantity: 1, unitPrice: 100 }],
      idempotencyKey,
    });

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource, tenantId);
    await ensureFixtureBranch(AppDataSource, tenantId, branchId);
    await ensureFixtureBranch(AppDataSource, tenantId, otherBranchId);
    const repo = AppDataSource.getRepository.bind(AppDataSource);
    const itemDao = new InventoryItemDao(repo(InventoryItem));
    const reservationDao = new InventoryReservationDao(repo(InventoryReservation));
    const sessionDao = new CashSessionDao(repo(CashSession));
    const priceListDao = new PriceListDao(repo(PriceListItem));
    const serviceTypeDao = new ServiceTypeDao(repo(ServiceType));
    const localService = new LocalService(new LocalDao(repo(Local)));
    customers = new CustomerDao(repo(Customer));
    inventory = new InventoryService(itemDao, new InventoryMovementDao(repo(InventoryMovement)), reservationDao);
    const reservations = new InventoryReservationService(reservationDao, inventory);
    cash = new CashService(
      sessionDao,
      new CashMovementDao(repo(CashMovement)),
      localService,
      new UserDao(repo(User)),
      makeUserRoleDao(),
      makeAuditLogStub(),
    );
    layaways = new LayawayService(
      new LayawayDao(repo(Layaway)),
      new LayawayItemDao(repo(LayawayItem)),
      customers,
      sessionDao,
      itemDao,
      reservations,
      priceListDao,
      localService,
    );
    payments = new CustomerPaymentService(new CustomerPaymentDao(repo(CustomerPayment)));
    sales = new SaleService(
      new SaleDao(repo(Sale)),
      new SaleItemDao(repo(SaleItem)),
      new SalePaymentDao(repo(SalePayment)),
      inventory,
      localService,
      sessionDao,
      serviceTypeDao,
      customers,
      makeDiscountCapService(),
      itemDao,
      priceListDao,
    );
    ({ notes, payments: notePayments } = buildRepairNoteServices());
    await inTenant(async () => {
      const config = await localService.getConfig();
      await localService.updateConfig({ ...config, taxRatePercent: 0 });
    });
    sessionId = (await inTenant(() => cash.openSession(branchId, 0))).id;
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("completa un apartado una sola vez y cobra solo su saldo", async () => {
    const [customer, item] = await Promise.all([makeCustomer(), makeItem(3)]);
    const layaway = await inTenant(() => openLayaway(customer.id, item.id));

    const { ok, errors } = await race(() =>
      layaways.complete(layaway.id, [{ method: "efectivo", amount: 60 }], sessionId),
    );

    expect(ok).toHaveLength(1);
    expect(errors.every((e) => e.includes("ya está completado"))).toBe(true);
    expect(total(await movementsOf("layaway", layaway.id))).toBe("100.00");
    expect((await inTenant(() => inventory.getById(item.id)))?.quantityOnHand).toBe(2);
  });

  it("no completa y cancela a la vez el mismo apartado", async () => {
    const [customer, item] = await Promise.all([makeCustomer(), makeItem(3)]);
    const layaway = await inTenant(() => openLayaway(customer.id, item.id));
    const results = await Promise.allSettled([
      inTenant(() => layaways.complete(layaway.id, [{ method: "efectivo", amount: 60 }], sessionId)),
      inTenant(() => layaways.cancel(layaway.id)),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const stored = await inTenant(() => layaways.getById(layaway.id));
    const completed = stored?.status === "completed";
    expect(total(await movementsOf("layaway", layaway.id))).toBe(completed ? "100.00" : "40.00");
    expect((await inTenant(() => inventory.getById(item.id)))?.quantityOnHand).toBe(completed ? 2 : 3);
  });

  it("rechaza cobrar un apartado en la caja de otra sucursal", async () => {
    const [customer, item] = await Promise.all([makeCustomer(), makeItem(1)]);
    const layaway = await inTenant(() => openLayaway(customer.id, item.id));
    const other = await inTenant(() => cash.openSession(otherBranchId, 0));

    await expect(
      inTenant(() => layaways.complete(layaway.id, [{ method: "efectivo", amount: 60 }], other.id)),
    ).rejects.toThrow("sucursal del apartado");
    expect(total(await movementsOf("layaway", layaway.id))).toBe("40.00");
  });

  it("entrega una nota una sola vez y cobra solo su saldo", async () => {
    const note = await inTenant(() =>
      notes.create({
        localId: branchId,
        customerName: "Entrega",
        receivedAt: "2026-01-01",
        totalValue: 100,
        status: "done",
        devices: [{ brand: "Samsung", model: "A52", reportedFailure: "No carga" }],
      }),
    );
    const { ok, errors } = await race(() =>
      notePayments.deliver(note.id, { payments: [{ method: "efectivo", amount: 100 }], createdByEmployeeId: "1" }),
    );

    expect(ok).toHaveLength(1);
    expect(errors.every((e) => e.includes("debe estar Lista"))).toBe(true);
    expect(total(await movementsOf("repair_note", note.id))).toBe("100.00");
  });

  it("no abona más de lo que el cliente debe", async () => {
    const [customer, item] = await Promise.all([makeCustomer(), makeItem(5)]);
    await inTenant(() => creditSale(customer.id, item.id));

    const { ok } = await race(() =>
      payments.register({ customerId: customer.id, localId: branchId, amount: 100, method: "efectivo" }),
    );

    expect(ok).toHaveLength(1);
    const rows = await AppDataSource.getRepository(CustomerPayment).findBy({ tenantId, customerId: customer.id });
    expect(total(rows)).toBe("100.00");
  });

  it("no rebasa el límite de crédito con ventas simultáneas", async () => {
    const [customer, item] = await Promise.all([makeCustomer(100), makeItem(10)]);
    const { ok, errors } = await race(() => creditSale(customer.id, item.id));

    expect(ok).toHaveLength(1);
    expect(errors.every((e) => e.includes("supera el límite"))).toBe(true);
    expect(await sumCreditBalance(AppDataSource.manager, tenantId, customer.id)).toBe("100.00");
  });

  it("cruza ventas con los mismos productos en distinto orden sin bloqueo mutuo", async () => {
    const [a, b] = [await makeItem(50), await makeItem(50)];
    const sell = (ids: string[]) =>
      inTenant(() =>
        sales.create(
          {
            localId: branchId,
            cashSessionId: sessionId,
            payments: [{ method: "efectivo", amount: 200 }],
            items: ids.map((referenceId) => ({
              lineType: "inventory_item" as const,
              referenceId,
              quantity: 1,
              unitPrice: 100,
            })),
          },
          ["owner"],
        ),
      );
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => sell(i % 2 ? [a.id, b.id] : [b.id, a.id])),
    );
    expect(results.filter((r) => r.status === "rejected")).toEqual([]);
  });

  it("todo movimiento de una caja cerrada entró en su corte", async () => {
    for (let round = 0; round < 5; round++) {
      const branch = `${Number(branchId) + 100 + round}`;
      await ensureFixtureBranch(AppDataSource, tenantId, branch);
      const session = await inTenant(() => cash.openSession(branch, 0));
      const register = () =>
        inTenant(() =>
          cash.registerMovement({ cashSessionId: session.id, type: "income", method: "efectivo", amount: 10 }),
        );
      const results = await Promise.allSettled([
        register(),
        register(),
        inTenant(() => cash.closeSession(session.id, 0, "Conteo")),
        register(),
        register(),
      ]);
      expect(results[2].status).toBe("fulfilled");
      const closed = await inTenant(() => cash.getSessionById(session.id));
      const rows = await AppDataSource.getRepository(CashMovement).findBy({ tenantId, cashSessionId: session.id });
      expect(new Decimal(closed!.variance!).negated().toFixed(2)).toBe(total(rows));
    }
  });

  describe("con clave de idempotencia", () => {
    it("un abono parcial repetido se registra una vez y devuelve el mismo registro", async () => {
      const [customer, item] = await Promise.all([makeCustomer(), makeItem(5)]);
      await inTenant(() => creditSale(customer.id, item.id));
      const idempotencyKey = randomUUID();
      const { ok, errors } = await race(() =>
        payments.register({ customerId: customer.id, localId: branchId, amount: 20, method: "efectivo", idempotencyKey }),
      );

      expect(errors).toEqual([]);
      expect(new Set(ok.map((p) => p.id)).size).toBe(1);
      expect(total(await movementsOf("customer_payment", ok[0].id))).toBe("20.00");
      expect(await sumCreditBalance(AppDataSource.manager, tenantId, customer.id)).toBe("80.00");
    });

    it("un apartado repetido se abre una vez", async () => {
      const [customer, item] = await Promise.all([makeCustomer(), makeItem(10)]);
      const idempotencyKey = randomUUID();
      const { ok, errors } = await race(() => openLayaway(customer.id, item.id, idempotencyKey));

      expect(errors).toEqual([]);
      expect(new Set(ok.map((l) => l.id)).size).toBe(1);
      expect(await inTenant(() => inventory.getAvailableQuantity(item.id))).toBe(9);
    });

    it("un movimiento de caja, uno de inventario y una nota repetidos quedan una vez", async () => {
      const item = await makeItem(1);
      const [cashKey, stockKey, noteKey] = [randomUUID(), randomUUID(), randomUUID()];
      const cashRace = await race(() =>
        cash.registerMovement({
          cashSessionId: sessionId,
          type: "income",
          method: "tarjeta",
          amount: 5,
          idempotencyKey: cashKey,
        }),
      );
      const stockRace = await race(() =>
        inventory.registerMovement({
          inventoryItemId: item.id,
          type: "in",
          quantity: 3,
          idempotencyKey: stockKey,
        }),
      );
      const noteRace = await race(() =>
        notes.create({
          localId: branchId,
          customerName: "Repetida",
          receivedAt: "2026-01-01",
          devices: [{ brand: "Samsung", model: "A52", reportedFailure: "No carga" }],
          idempotencyKey: noteKey,
        }),
      );

      for (const { ok, errors } of [cashRace, stockRace, noteRace]) {
        expect(errors).toEqual([]);
        expect(new Set((ok as Array<{ id: string }>).map((row) => row.id)).size).toBe(1);
      }
      expect((await inTenant(() => inventory.getById(item.id)))?.quantityOnHand).toBe(4);
    });

    it("la misma clave con otros datos se rechaza y no registra nada nuevo", async () => {
      const [customer, item] = await Promise.all([makeCustomer(), makeItem(20)]);
      await inTenant(() => creditSale(customer.id, item.id));
      const note = (idempotencyKey: string, customerName: string) =>
        notes.create({
          localId: branchId,
          customerName,
          receivedAt: "2026-01-01",
          devices: [{ brand: "Samsung", model: "A52", reportedFailure: "No carga" }],
          idempotencyKey,
        });
      const sale = (idempotencyKey: string, quantity: number) =>
        sales.create(
          {
            localId: branchId,
            cashSessionId: sessionId,
            payments: [{ method: "tarjeta", amount: quantity * 100 }],
            items: [{ lineType: "inventory_item", referenceId: item.id, quantity, unitPrice: 100 }],
            idempotencyKey,
          },
          ["owner"],
        );
      const layaway = (idempotencyKey: string, depositAmount: number) =>
        layaways.open({
          customerId: customer.id,
          cashSessionId: sessionId,
          depositAmount,
          depositMethod: "efectivo",
          expiresAt: "2099-12-31",
          items: [{ inventoryItemId: item.id, quantity: 1, unitPrice: 100 }],
          idempotencyKey,
        });
      const cases: Array<[string, Array<(key: string) => Promise<{ id: string }>>]> = [
        ["caja", [5, 6].map((amount) => (idempotencyKey) =>
          cash.registerMovement({ cashSessionId: sessionId, type: "income", method: "tarjeta", amount, idempotencyKey }))],
        ["abono", [10, 11].map((amount) => (idempotencyKey) =>
          payments.register({ customerId: customer.id, localId: branchId, amount, method: "efectivo", idempotencyKey }))],
        ["inventario", [1, 2].map((quantity) => (idempotencyKey) =>
          inventory.registerMovement({ inventoryItemId: item.id, type: "in", quantity, idempotencyKey }))],
        ["nota", ["Ana", "Beto"].map((name) => (key) => note(key, name))],
        ["venta", [1, 2].map((quantity) => (key) => sale(key, quantity))],
        ["apartado", [40, 50].map((deposit) => (key) => layaway(key, deposit))],
      ];

      for (const [name, [first, other]] of cases) {
        const key = randomUUID();
        const created = await inTenant(() => first(key));
        const before = await AppDataSource.getRepository(CashMovement).countBy({ tenantId });
        await expect(inTenant(() => other(key)), name).rejects.toMatchObject({
          status: 409,
          errorCode: "IDEMPOTENCY_KEY_REUSED",
        });
        expect((await inTenant(() => first(key))).id, name).toBe(created.id);
        expect(await AppDataSource.getRepository(CashMovement).countBy({ tenantId }), name).toBe(before);
      }
    });

    it("un registro anterior a la huella se sigue devolviendo", async () => {
      const idempotencyKey = randomUUID();
      const register = (amount: number) =>
        inTenant(() =>
          cash.registerMovement({ cashSessionId: sessionId, type: "income", method: "tarjeta", amount, idempotencyKey }),
        );
      const created = await register(5);
      await AppDataSource.getRepository(CashMovement).update(created.id, { idempotencyHash: null });
      expect((await register(6)).id).toBe(created.id);
    });

    it("la misma clave en otro taller no devuelve el registro ajeno", async () => {
      const idempotencyKey = randomUUID();
      const register = (id: string, cashSessionId: string) =>
        runWithTenant(id, () =>
          cash.registerMovement({ cashSessionId, type: "income", method: "tarjeta", amount: 5, idempotencyKey }),
        );
      const otherTenant = `${Date.now()}6`;
      await ensureFixtureTenant(AppDataSource, otherTenant);
      const foreignBranch = `${Number(branchId) + 500}`;
      await ensureFixtureBranch(AppDataSource, otherTenant, foreignBranch);
      const foreignSession = await runWithTenant(otherTenant, () => cash.openSession(foreignBranch, 0));

      const mine = await register(tenantId, sessionId);
      const theirs = await register(otherTenant, foreignSession.id);
      expect(theirs.id).not.toBe(mine.id);
      expect(theirs.tenantId).toBe(otherTenant);
    });
  });
});
