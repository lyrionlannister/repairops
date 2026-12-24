import { read, utils } from "xlsx";
import { Decimal } from "decimal.js";
import { toMoney } from "../../../core/common/utils/money.js";
import { detectFileKind, isValidXlsx } from "../../../core/common/utils/file-content.js";
import { BusinessError } from "../../../core/http/business-error.js";
import type { InventoryItemKind } from "../entities/inventory-item.entity.js";

export interface InventoryImportRow {
  name: string;
  sku: string | null;
  kind: InventoryItemKind;
  costPrice: string;
  salePrice: string;
  quantity: number;
}

export interface InventoryImportResult {
  rows: InventoryImportRow[];
  errors: string[];
}

const HEADER_MAP: Record<string, keyof InventoryImportRow> = {
  nombre: "name",
  name: "name",
  sku: "sku",
  codigo: "sku",
  tipo: "kind",
  kind: "kind",
  preciocosto: "costPrice",
  costo: "costPrice",
  costprice: "costPrice",
  precioventa: "salePrice",
  precio: "salePrice",
  saleprice: "salePrice",
  cantidad: "quantity",
  stock: "quantity",
  quantity: "quantity",
};

function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const cellText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "";

function parseMoney(value: unknown): Decimal | null {
  if (typeof value === "number") return Number.isFinite(value) ? new Decimal(value) : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const parsed = new Decimal(value.trim());
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
}

// Límites de importación (OWASP M8). Un taller importa su catálogo, no un
// millón de filas: 20.000 filas de datos y 64 columnas sobran para eso y
// acotan la memoria que un archivo hostil puede expandir en el proceso que
// atiende a todos los tenants. El xlsx además se acota por tamaño
// descomprimido (zip bomb) antes de parsear. No hay timeout de parseo: es
// síncrono y un timeout real exigiría un worker; con estos topes el trabajo
// máximo está acotado por construcción.
export const MAX_IMPORT_ROWS = 20_000;
const MAX_IMPORT_COLUMNS = 64;
const MAX_XLSX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

/**
 * Lee un CSV o Excel validando primero el contenido real (magic bytes, no
 * la extensión que manda el cliente): xlsx = zip con xl/workbook.xml,
 * xls = OLE2, csv = texto UTF-8. Cualquier otra cosa se rechaza sin parsear.
 */
export function parseInventoryImportFile(buffer: Buffer): InventoryImportResult {
  const kind = detectFileKind(buffer);
  if (kind === "unknown" || kind === "pdf") {
    throw new BusinessError("Formato no soportado: sube un CSV o un Excel (.xlsx, .xls)");
  }
  if (kind === "xlsx" && !isValidXlsx(buffer, MAX_XLSX_UNCOMPRESSED_BYTES)) {
    throw new BusinessError(
      "El archivo Excel no es válido o es demasiado grande al descomprimir",
    );
  }

  // bookSheets primero para conocer la primera hoja y parsear SOLO esa:
  // las demás hojas de un workbook hostil no se expanden en memoria.
  // sheetRows acota lo que SheetJS materializa (encabezado + tope + 1 fila
  // centinela para detectar el exceso y rechazar en vez de truncar).
  const { SheetNames } = read(buffer, { type: "buffer", bookSheets: true });
  const firstSheet = SheetNames[0];
  if (!firstSheet) {
    throw new BusinessError("El archivo no tiene hojas para importar");
  }
  const workbook = read(buffer, {
    type: "buffer",
    sheets: [firstSheet],
    sheetRows: MAX_IMPORT_ROWS + 2,
  });
  const sheet = workbook.Sheets[firstSheet];
  if (!sheet) {
    throw new BusinessError("El archivo no tiene hojas para importar");
  }

  // El rango declarado delata hojas dispersas gigantes (ej. una celda en la
  // fila un millón) antes de que sheet_to_json las materialice.
  const rangeRef = sheet["!ref"];
  if (rangeRef) {
    const range = utils.decode_range(rangeRef);
    if (range.e.c - range.s.c + 1 > MAX_IMPORT_COLUMNS) {
      throw new BusinessError(
        `El archivo tiene demasiadas columnas (máximo ${MAX_IMPORT_COLUMNS})`,
      );
    }
  }

  const rawRows = utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  if (rawRows.length > MAX_IMPORT_ROWS) {
    throw new BusinessError(
      `El archivo tiene demasiadas filas (máximo ${MAX_IMPORT_ROWS.toLocaleString("es")})`,
    );
  }

  const rows: InventoryImportRow[] = [];
  const errors: string[] = [];

  rawRows.forEach((raw, index) => {
    const mapped: Partial<Record<keyof InventoryImportRow, unknown>> = {};
    for (const [key, value] of Object.entries(raw)) {
      const canonical = HEADER_MAP[normalizeHeader(key)];
      if (canonical) mapped[canonical] = value;
    }

    const rowNumber = index + 2; // +1 por el encabezado, +1 por ser 1-indexado
    const name = cellText(mapped.name).trim();
    const salePrice = parseMoney(mapped.salePrice);

    if (!name) {
      errors.push(`Fila ${rowNumber}: falta el nombre`);
      return;
    }
    if (salePrice === null || salePrice.isNegative()) {
      errors.push(`Fila ${rowNumber}: precio de venta inválido`);
      return;
    }

    const kindRaw = normalizeHeader(cellText(mapped.kind ?? "accessory"));
    const kind: InventoryItemKind =
      kindRaw === "part" || kindRaw === "refaccion"
        ? "part"
        : kindRaw === "device" || kindRaw === "equipo" || kindRaw === "celular"
          ? "device"
          : "accessory";
    const costPrice = parseMoney(mapped.costPrice) ?? new Decimal(0);
    const quantity = Number(mapped.quantity) || 0;
    const sku = cellText(mapped.sku).trim();

    rows.push({
      name,
      sku: sku || null,
      kind,
      costPrice: toMoney(costPrice),
      salePrice: toMoney(salePrice),
      quantity,
    });
  });

  return { rows, errors };
}
