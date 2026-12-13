import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../src/core/config/data-source.js";
import { runWithTenant } from "../../src/core/tenancy/tenant-context.js";
import { UNPAGED_LIST_LIMIT } from "../../src/core/common/dtos/page-query.dto.js";
import { Customer } from "../../src/commerce/customers/entities/customer.entity.js";
import { Layaway } from "../../src/commerce/customers/entities/layaway.entity.js";
import { LayawayDao } from "../../src/commerce/customers/daos/layaway.dao.js";
import { Quote } from "../../src/commerce/quotes/entities/quote.entity.js";
import { QuoteDao } from "../../src/commerce/quotes/daos/quote.dao.js";
import { Supplier } from "../../src/commerce/suppliers/entities/supplier.entity.js";
import { SupplierDao } from "../../src/commerce/suppliers/daos/supplier.dao.js";
import { PriceListItem } from "../../src/commerce/price-list/entities/price-list-item.entity.js";
import { PriceListDao } from "../../src/commerce/price-list/daos/price-list.dao.js";
import { InventoryItem } from "../../src/commerce/inventory/entities/inventory-item.entity.js";
import { InventoryItemDao } from "../../src/commerce/inventory/daos/inventory-item.dao.js";
import { InventoryTransfer } from "../../src/commerce/inventory/entities/inventory-transfer.entity.js";
import { InventoryTransferDao } from "../../src/commerce/inventory/daos/inventory-transfer.dao.js";
import { Sale } from "../../src/commerce/inventory/entities/sale.entity.js";
import { SaleDao } from "../../src/commerce/inventory/daos/sale.dao.js";
import { ServiceType } from "../../src/commerce/service-types/entities/service-type.entity.js";
import { ServiceTypeDao } from "../../src/commerce/service-types/daos/service-type.dao.js";
import { RepairNote } from "../../src/commerce/repair-notes/entities/repair-note.entity.js";
import { RepairNoteDao } from "../../src/commerce/repair-notes/daos/repair-note.dao.js";
import { generatePublicRef } from "../../src/commerce/repair-notes/utils/public-ref.js";

// Rama sin `page` de los listados: tope de UNPAGED_LIST_LIMIT filas y aislamiento
// entre talleres (tenant A nunca ve filas de tenant B).
describe("listados sin paginar", () => {
  const base = Date.now();
  const tenantA = `${base}81`;
  const tenantB = `${base}82`;
  const inA = <T>(fn: () => Promise<T>) => runWithTenant(tenantA, fn);
  const inB = <T>(fn: () => Promise<T>) => runWithTenant(tenantB, fn);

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
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("suppliers: caps the unpaged list and isolates tenants", async () => {
    const dao = new SupplierDao(AppDataSource.getRepository(Supplier));
    const many = Array.from({ length: UNPAGED_LIST_LIMIT + 1 }, (_, i) => ({
      tenantId: tenantA,
      name: `Prov ${String(i).padStart(4, "0")}`,
      phone: "1",
    }));
    await AppDataSource.getRepository(Supplier).save(
      [...many, { tenantId: tenantB, name: "Prov B", phone: "2" }] as Partial<Supplier>[],
      { chunk: 200 },
    );

    const listA = await inA(() => dao.findAllOrdered());
    const listB = await inB(() => dao.findAllOrdered());

    expect(listA).toHaveLength(UNPAGED_LIST_LIMIT);
    expect(listA.every((s) => s.tenantId === tenantA)).toBe(true);
    expect(listA[0]?.name).toBe("Prov 0000");
    expect(listB.map((s) => s.name)).toEqual(["Prov B"]);
  });

  it("repair notes: isolate tenants on the unpaged list", async () => {
    const dao = new RepairNoteDao(AppDataSource.getRepository(RepairNote));
    const note = (tenantId: string, controlNumber: number, customerName: string) => ({
      tenantId,
      localId: "1",
      controlNumber,
      publicRef: generatePublicRef(),
      customerName,
      receivedAt: "2026-01-01",
      receivedTime: "10:00",
    });
    await AppDataSource.getRepository(RepairNote).save([
      note(tenantA, 1, "Ana"),
      note(tenantB, 1, "Beto"),
    ]);

    expect((await inA(() => dao.findAllOrdered())).map((n) => n.customerName)).toEqual(["Ana"]);
    expect((await inB(() => dao.findAllOrdered())).map((n) => n.customerName)).toEqual(["Beto"]);
  });

  it("quotes, sales and layaways: isolate tenants on the unpaged list", async () => {
    await AppDataSource.getRepository(Quote).save([
      { tenantId: tenantA, localId: "1", quoteNumber: 1, customerName: "Ana", status: "pending" },
      { tenantId: tenantB, localId: "1", quoteNumber: 1, customerName: "Beto", status: "pending" },
    ] as Partial<Quote>[]);
    const quotes = new QuoteDao(AppDataSource.getRepository(Quote));
    expect((await inA(() => quotes.findAllOrdered())).map((q) => q.customerName)).toEqual(["Ana"]);
    expect((await inB(() => quotes.findAllOrdered())).map((q) => q.customerName)).toEqual(["Beto"]);

    const sale = (tenantId: string, customerName: string) => ({
      tenantId,
      localId: "1",
      saleNumber: 1,
      customerName,
      cashSessionId: "1",
      subtotal: "1.00",
      totalValue: "1.00",
    });
    await AppDataSource.getRepository(Sale).save([sale(tenantA, "Ana"), sale(tenantB, "Beto")]);
    const sales = new SaleDao(AppDataSource.getRepository(Sale));
    expect((await inA(() => sales.findAllOrdered())).map((s) => s.customerName)).toEqual(["Ana"]);
    expect((await inB(() => sales.findAllOrdered())).map((s) => s.customerName)).toEqual(["Beto"]);

    const [ana, beto] = await AppDataSource.getRepository(Customer).save([
      { tenantId: tenantA, name: "Ana" },
      { tenantId: tenantB, name: "Beto" },
    ] as Partial<Customer>[]);
    const layaway = (tenantId: string, customerId: string) => ({
      tenantId,
      localId: "1",
      customerId,
      status: "open" as const,
      totalValue: 100,
      depositAmount: 20,
      depositMethod: "efectivo" as const,
      expiresAt: "2026-12-31",
    });
    await AppDataSource.getRepository(Layaway).save([
      layaway(tenantA, ana!.id),
      layaway(tenantB, beto!.id),
    ] as Partial<Layaway>[]);
    const layaways = new LayawayDao(AppDataSource.getRepository(Layaway));
    expect((await inA(() => layaways.findAllOrdered())).map((l) => l.customerId)).toEqual([
      ana!.id,
    ]);
    expect((await inB(() => layaways.findAllOrdered())).map((l) => l.customerId)).toEqual([
      beto!.id,
    ]);
  });

  it("inventory, transfers, price list and service types: isolate tenants on the unpaged list", async () => {
    const [from, to, other] = await AppDataSource.getRepository(InventoryItem).save([
      item(tenantA, "Origen"),
      item(tenantA, "Destino"),
      item(tenantB, "Ajeno"),
    ]);
    const items = new InventoryItemDao(AppDataSource.getRepository(InventoryItem));
    expect((await inA(() => items.findAllOrdered())).map((i) => i.name)).toEqual([
      "Destino",
      "Origen",
    ]);
    expect((await inB(() => items.findAllOrdered())).map((i) => i.name)).toEqual(["Ajeno"]);

    await AppDataSource.getRepository(InventoryTransfer).save([
      { tenantId: tenantA, fromInventoryItemId: from!.id, toInventoryItemId: to!.id, quantity: 1 },
      {
        tenantId: tenantB,
        fromInventoryItemId: other!.id,
        toInventoryItemId: other!.id,
        quantity: 2,
      },
    ]);
    const transfers = new InventoryTransferDao(AppDataSource.getRepository(InventoryTransfer));
    expect((await inA(() => transfers.findAllOrdered())).map((t) => t.quantity)).toEqual([1]);
    expect((await inB(() => transfers.findAllOrdered())).map((t) => t.quantity)).toEqual([2]);

    const [supplierA, supplierB] = await AppDataSource.getRepository(Supplier).save([
      { tenantId: tenantA, name: "Lista A", phone: "1" },
      { tenantId: tenantB, name: "Lista B", phone: "2" },
    ] as Partial<Supplier>[]);
    await AppDataSource.getRepository(PriceListItem).save([
      {
        tenantId: tenantA,
        supplierId: supplierA!.id,
        brand: "Samsung",
        model: "A15",
        price: "10.00",
      },
      {
        tenantId: tenantB,
        supplierId: supplierB!.id,
        brand: "Motorola",
        model: "G84",
        price: "20.00",
      },
    ] as Partial<PriceListItem>[]);
    const priceList = new PriceListDao(AppDataSource.getRepository(PriceListItem));
    expect((await inA(() => priceList.findAllOrdered())).map((p) => p.model)).toEqual(["A15"]);
    expect((await inB(() => priceList.findAllOrdered())).map((p) => p.model)).toEqual(["G84"]);

    await AppDataSource.getRepository(ServiceType).save([
      { tenantId: tenantA, name: "Diagnóstico A" },
      { tenantId: tenantA, name: "Software A" },
      { tenantId: tenantB, name: "Diagnóstico B" },
    ]);
    const serviceTypes = new ServiceTypeDao(AppDataSource.getRepository(ServiceType));
    expect((await inA(() => serviceTypes.findAllOrdered(1))).map((s) => s.name)).toEqual([
      "Diagnóstico A",
    ]);
    expect((await inA(() => serviceTypes.findAllOrdered())).map((s) => s.name)).toEqual([
      "Diagnóstico A",
      "Software A",
    ]);
    expect((await inB(() => serviceTypes.findAllOrdered())).map((s) => s.name)).toEqual([
      "Diagnóstico B",
    ]);
  });

  it("sales: the saleNumber filter finds the exact folio of the current tenant only", async () => {
    const sales = new SaleDao(AppDataSource.getRepository(Sale));
    const sale = (tenantId: string, saleNumber: number) => ({
      tenantId,
      localId: "1",
      saleNumber,
      cashSessionId: "1",
      subtotal: "1.00",
      totalValue: "1.00",
    });
    await AppDataSource.getRepository(Sale).save([
      sale(tenantA, 7),
      sale(tenantA, 17),
      sale(tenantB, 70),
    ]);
    const page = { page: 1, pageSize: 10 };

    const exact = await inA(() => sales.findPage({ branchId: null, saleNumber: 7 }, page));
    const foreign = await inA(() => sales.findPage({ branchId: null, saleNumber: 70 }, page));

    expect(exact.items.map((s) => s.saleNumber)).toEqual([7]);
    expect(foreign.total).toBe(0);
  });
});
