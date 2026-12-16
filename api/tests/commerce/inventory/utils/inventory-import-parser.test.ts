import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import {
  MAX_IMPORT_ROWS,
  parseInventoryImportFile,
} from "../../../../src/commerce/inventory/utils/inventory-import-parser.js";

function toCsvBuffer(rows: string[]): Buffer {
  return Buffer.from(rows.join("\n"), "utf-8");
}

function toXlsxBuffer(rows: Record<string, unknown>[]): Buffer {
  const sheet = utils.json_to_sheet(rows);
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, sheet, "Sheet1");
  return write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

describe("parseInventoryImportFile", () => {
  it("parsea un CSV con encabezados en español, con cantidad inicial opcional", () => {
    const csv = toCsvBuffer([
      "Nombre,SKU,Tipo,Precio Costo,Precio Venta,Cantidad",
      "Funda iPhone 13,FND-13,accesorio,50,120,10",
      "Pantalla A52,SCR-A52,refaccion,500,900,",
    ]);

    const { rows, errors } = parseInventoryImportFile(csv);

    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { name: "Funda iPhone 13", sku: "FND-13", kind: "accessory", costPrice: "50.00", salePrice: "120.00", quantity: 10 },
      { name: "Pantalla A52", sku: "SCR-A52", kind: "part", costPrice: "500.00", salePrice: "900.00", quantity: 0 },
    ]);
  });

  it("parsea un XLSX con encabezados en inglés", () => {
    const xlsx = toXlsxBuffer([
      { name: "Cable USB-C", sku: "CBL-1", kind: "accessory", costPrice: 20, salePrice: 60, quantity: 5 },
    ]);

    const { rows, errors } = parseInventoryImportFile(xlsx);

    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { name: "Cable USB-C", sku: "CBL-1", kind: "accessory", costPrice: "20.00", salePrice: "60.00", quantity: 5 },
    ]);
  });

  it("reporta filas inválidas por número de fila en vez de importarlas a medias", () => {
    const csv = toCsvBuffer([
      "Nombre,Precio Venta",
      "Sin precio,",
      ",100",
    ]);

    const { rows, errors } = parseInventoryImportFile(csv);

    expect(rows).toEqual([]);
    expect(errors).toEqual([
      "Fila 2: precio de venta inválido",
      "Fila 3: falta el nombre",
    ]);
  });

  // OWASP M8: el contenido manda, no la extensión que declare el cliente.
  it("rechaza contenido que no es CSV ni Excel (PDF o binario disfrazado)", () => {
    const pdf = Buffer.from("%PDF-1.7\n%contenido falso de excel", "utf-8");
    expect(() => parseInventoryImportFile(pdf)).toThrow("Formato no soportado");

    const binary = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]); // MZ ejecutable
    expect(() => parseInventoryImportFile(binary)).toThrow("Formato no soportado");
  });

  it("rechaza un zip que no es un xlsx de verdad (sin xl/workbook.xml)", () => {
    // Zip mínimo válido (solo EOCD, sin entradas): firma PK pero no es Excel.
    const emptyZip = Buffer.alloc(22);
    emptyZip.writeUInt32LE(0x06054b50, 0);
    const fakeXlsx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), emptyZip]);
    expect(() => parseInventoryImportFile(fakeXlsx)).toThrow("no es válido");
  });

  it("rechaza un xlsx con más filas que el tope de importación", () => {
    const aoa: unknown[][] = [["Nombre", "Precio Venta"]];
    for (let i = 0; i < MAX_IMPORT_ROWS + 1; i += 1) aoa.push([`Producto ${i}`, 100]);
    const sheet = utils.aoa_to_sheet(aoa);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, sheet, "Sheet1");
    const xlsx = write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;

    expect(() => parseInventoryImportFile(xlsx)).toThrow("demasiadas filas");
  });

  it("rechaza una hoja con demasiadas columnas", () => {
    const header = Array.from({ length: 100 }, (_, i) => `Columna ${i}`);
    const sheet = utils.aoa_to_sheet([header, header.map(() => "x")]);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, sheet, "Sheet1");
    const xlsx = write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;

    expect(() => parseInventoryImportFile(xlsx)).toThrow("demasiadas columnas");
  });
});
