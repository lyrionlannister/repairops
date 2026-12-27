import { describe, expect, it } from "vitest";
import { applyListParams, readPage, readPageSize } from "@common/utils/list-params";
import { foldText, matchesSearch } from "@common/utils/fold-text";
import { parseStatusFilter, statusFilterOptions } from "@commerce/repair-notes/utils/status-filter";
import { inventoryFilterParams, readInventoryFilter } from "@commerce/inventory/utils/inventory-filter";
import {
  countProgress,
  countTabOptions,
  filterCountLines,
  parseCountedQuantity,
  startCountLabel,
} from "@commerce/inventory/utils/count-lines";
import type { InventoryCountItemRecord } from "@commerce/inventory/types/inventory-counts";
import { parseCustomerTab } from "@commerce/customers/utils/history-rows";

describe("parámetros de lista en la URL", () => {
  it("agrega, reemplaza y quita sin tocar los demás", () => {
    const next = applyListParams(new URLSearchParams("search=ana&page=3"), {
      page: undefined,
      status: "done",
    });
    expect(next.toString()).toBe("search=ana&status=done");
  });

  it("ignora páginas y tamaños inválidos", () => {
    expect(readPage(new URLSearchParams("page=-2"))).toBe(1);
    expect(readPage(new URLSearchParams("page=abc"))).toBe(1);
    expect(readPage(new URLSearchParams("page=4"))).toBe(4);
    expect(readPageSize(new URLSearchParams("size=5000"))).toBe(15);
    expect(readPageSize(new URLSearchParams("size=30"))).toBe(30);
  });
});

describe("búsqueda sin acentos", () => {
  it("encuentra con y sin acento, y tolera campos vacíos", () => {
    expect(foldText("Peñón MÉXICO")).toBe("penon mexico");
    expect(matchesSearch("jose", "José Ramírez")).toBe(true);
    expect(matchesSearch("ramírez", "Jose Ramirez")).toBe(true);
    expect(matchesSearch("x", null, undefined)).toBe(false);
    expect(matchesSearch("  ", null)).toBe(true);
  });
});

describe("filtros", () => {
  it("las notas abren en las que siguen en taller", () => {
    expect(parseStatusFilter(null)).toBe("open");
    expect(parseStatusFilter("inventado")).toBe("open");
    expect(parseStatusFilter("all")).toBe("all");
  });

  it("un estado sin notas cuenta cero, y sin datos no muestra número", () => {
    const options = statusFilterOptions({ total: 4, open: 3, byStatus: { done: 3 } });
    expect(options.find((option) => option.value === "done")?.count).toBe(3);
    expect(options.find((option) => option.value === "received")?.count).toBe(0);
    expect(statusFilterOptions(null)[0]?.count).toBeUndefined();
  });

  it("el filtro de inventario sobrevive ida y vuelta por la URL", () => {
    for (const filter of ["all", "critical", "part", "accessory", "device"] as const) {
      const { stock, kind } = inventoryFilterParams(filter);
      expect(readInventoryFilter(stock ?? null, kind ?? null)).toBe(filter);
    }
  });

  it("una pestaña desconocida del cliente cae en Equipos", () => {
    expect(parseCustomerTab("x")).toBe("notes");
    expect(parseCustomerTab("debts")).toBe("debts");
  });
});

describe("conteo de inventario", () => {
  const line = (id: string, data: Partial<InventoryCountItemRecord> = {}) =>
    ({
      id,
      itemName: `Batería ${id}`,
      itemSku: `SKU-${id}`,
      countedQuantity: null,
      reason: null,
      ...data,
    }) as InventoryCountItemRecord;
  const lines = [line("1"), line("2", { countedQuantity: 0 }), line("3", { countedQuantity: 5, reason: "Merma" })];
  const none = new Set<string>();
  const ids = (result: InventoryCountItemRecord[]) => result.map((item) => item.id);

  it("contar cero cuenta como contado", () => {
    expect(countProgress(lines)).toEqual({ counted: 2, total: 3, pending: 1, percent: 67 });
    expect(ids(filterCountLines(lines, "pending", "", none))).toEqual(["1"]);
    expect(ids(filterCountLines(lines, "counted", "", none))).toEqual(["2", "3"]);
  });

  it("busca por nombre sin acento o por SKU", () => {
    expect(ids(filterCountLines(lines, "all", "bateria 2", none))).toEqual(["2"]);
    expect(ids(filterCountLines(lines, "all", "sku-3", none))).toEqual(["3"]);
  });

  it("solo pide motivo a las líneas que la API rechazó y siguen sin él", () => {
    const missing = new Set(["2", "3"]);
    expect(ids(filterCountLines(lines, "reason", "", missing))).toEqual(["2"]);
    expect(countTabOptions(lines, missing)[0]).toEqual({ value: "reason", label: "Falta motivo", count: 1 });
    expect(countTabOptions(lines, none)[0]?.value).toBe("pending");
  });

  it("solo acepta enteros no negativos", () => {
    expect(parseCountedQuantity("0")).toBe(0);
    expect(parseCountedQuantity("")).toBeNull();
    expect(parseCountedQuantity("-1")).toBeNull();
    expect(parseCountedQuantity("1.5")).toBeNull();
  });
});

describe("inicio del conteo", () => {
  it("ofrece continuar el conteo abierto en vez de abrir otro", () => {
    expect(startCountLabel("ready", 12)).toBe("Continuar conteo #12");
    expect(startCountLabel("ready")).toBe("Abrir conteo");
    expect(startCountLabel("checking")).toBe("Buscando conteo abierto…");
    expect(startCountLabel("failed")).toBe("Reintentar");
  });
});
