import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CreateCustomerDto } from "../../../src/commerce/customers/dtos/create-customer.dto.js";
import { CreateSupplierDto } from "../../../src/commerce/suppliers/dtos/create-supplier.dto.js";
import { CreateBranchDto } from "../../../src/identity/branches/dtos/create-branch.dto.js";
import { CreatePriceListItemDto } from "../../../src/commerce/price-list/dtos/create-price-list-item.dto.js";
import { CreateMessageTemplateDto } from "../../../src/messaging/message-templates/dtos/create-message-template.dto.js";
import { UpdateMessageTemplateDto } from "../../../src/messaging/message-templates/dtos/update-message-template.dto.js";
import { UpdateInventoryItemDto } from "../../../src/commerce/inventory/dtos/update-inventory-item.dto.js";
import { CreateRepairNoteDto } from "../../../src/commerce/repair-notes/dtos/create-repair-note.dto.js";

// Regresión OWASP A1: los DTOs de las rutas que antes pasaban req.body
// crudo descartan con whitelist todo lo que no es campo legítimo
// (id/publicId/tenantId y campos que fija el servidor).
describe("DTOs con whitelist (mass-assignment)", () => {
  const strip = async <T extends object>(cls: new () => T, body: Record<string, unknown>) => {
    const dto = plainToInstance(cls, body);
    const errors = await validate(dto, { whitelist: true });
    expect(errors).toEqual([]);
    return dto as Record<string, unknown>;
  };

  it("descarta identidad y tenant en clientes, proveedores y sucursales", async () => {
    const evil = { id: "9", publicId: "x", tenantId: "999", isActive: false };
    expect(await strip(CreateCustomerDto, { name: "Ana", ...evil })).toEqual({ name: "Ana" });
    expect(await strip(CreateSupplierDto, { name: "Prov", ...evil })).toEqual({ name: "Prov" });
    expect(await strip(CreateBranchDto, { name: "Centro", ...evil })).toEqual({ name: "Centro" });
  });

  it("descarta identidad y tenant en precios y plantillas; la clave no se edita", async () => {
    const price = await strip(CreatePriceListItemDto, {
      brand: "Samsung",
      model: "A15",
      price: 100,
      supplierId: "1",
      tenantId: "999",
      id: "9",
    });
    expect(price).toEqual({ brand: "Samsung", model: "A15", price: 100, supplierId: "1" });

    const template = await strip(CreateMessageTemplateDto, {
      key: "saludo",
      text: "Hola",
      tenantId: "999",
    });
    expect(template).toEqual({ key: "saludo", text: "Hola" });

    const edited = await strip(UpdateMessageTemplateDto, {
      text: "Hola de nuevo",
      key: "otra",
      tenantId: "999",
    });
    expect(edited).toEqual({ text: "Hola de nuevo" });
  });

  it("en inventario no se escribe quantityOnHand ni tenantId por PATCH", async () => {
    const item = await strip(UpdateInventoryItemDto, {
      name: "Pantalla",
      quantityOnHand: 9999,
      tenantId: "999",
      id: "9",
    });
    expect(item).toEqual({ name: "Pantalla" });
  });

  it("en notas descarta folio, referencia pública y tenant, también en equipos", async () => {
    const note = await strip(CreateRepairNoteDto, {
      customerName: "Ana",
      receivedAt: "2026-01-01",
      devices: [
        {
          brand: "Marca",
          model: "Modelo",
          reportedFailure: "Falla",
          id: "9",
          tenantId: "999",
          repairNoteId: "9",
        },
      ],
      tenantId: "999",
      controlNumber: 999999,
      publicRef: "HACKEADO",
      receivedTime: "00:00",
    });
    expect(note["tenantId"]).toBeUndefined();
    expect(note["controlNumber"]).toBeUndefined();
    expect(note["publicRef"]).toBeUndefined();
    expect(note["receivedTime"]).toBeUndefined();
    expect(note["devices"]).toEqual([
      { brand: "Marca", model: "Modelo", reportedFailure: "Falla" },
    ]);
  });
});
