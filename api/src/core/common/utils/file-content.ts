// Validación de contenido real de archivos subidos (OWASP M8): la extensión
// y el Content-Type los manda el cliente y no prueban nada; lo que manda es
// la firma (magic bytes) del buffer. Lo usan la importación de inventario
// (CSV/XLSX/XLS) y el import-staging de proveedores (PDF/XLSX/XLS).

export type DetectedFileKind = "xlsx" | "xls" | "pdf" | "csv" | "unknown";

const XLSX_ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]; // "PK\x03\x04": zip (xlsx es un zip)
const XLS_OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // OLE2 (xls viejo)
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

const startsWith = (buffer: Buffer, signature: number[]): boolean =>
  buffer.length >= signature.length && signature.every((byte, i) => buffer[i] === byte);

// Un CSV no tiene firma: se acepta como texto si el inicio decodifica como
// UTF-8 (con o sin BOM) y no trae bytes de control de binario. Un binario
// disfrazado (ejecutable, imagen, zip sin firma PK) cae en "unknown".
function looksLikeText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 8192);
  if (sample.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample, { stream: buffer.length > sample.length });
  } catch {
    return false;
  }
  let control = 0;
  for (const byte of sample) {
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) control += 1;
  }
  return control / sample.length < 0.01;
}

export function detectFileKind(buffer: Buffer): DetectedFileKind {
  if (startsWith(buffer, XLSX_ZIP_SIGNATURE)) return "xlsx";
  if (startsWith(buffer, XLS_OLE_SIGNATURE)) return "xls";
  if (startsWith(buffer, PDF_SIGNATURE)) return "pdf";
  if (buffer.length > 0 && looksLikeText(buffer)) return "csv";
  return "unknown";
}

export interface ZipInspection {
  entryCount: number;
  // Suma de tamaños sin comprimir según el directorio central: es lo que el
  // parser va a expandir en memoria, el dato que delata un zip bomb.
  totalUncompressedBytes: number;
  hasWorkbook: boolean;
}

// Lee el directorio central del zip (sin descomprimir nada) para acotar el
// tamaño expandido antes de entregarle el buffer a SheetJS o a n8n.
// Devuelve null si el zip está corrupto/truncado o usa zip64 (un xlsx
// legítimo de importación no necesita zip64: eso ya es sospechoso).
export function inspectZip(buffer: Buffer): ZipInspection | null {
  // End of central directory: firma PK\x05\x06 + 18 bytes, con comentario
  // opcional de hasta 64 KiB al final.
  const minEocd = 22;
  if (buffer.length < minEocd) return null;
  let eocd = -1;
  const scanStart = Math.max(0, buffer.length - minEocd - 0xffff);
  for (let i = buffer.length - minEocd; i >= scanStart; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return null;

  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    return null; // zip64
  }
  if (centralOffset + centralSize > buffer.length) return null;

  let totalUncompressedBytes = 0;
  let hasWorkbook = false;
  let offset = centralOffset;
  for (let entry = 0; entry < entryCount; entry += 1) {
    // Entrada del directorio central: firma PK\x01\x02, 46 bytes fijos.
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) return null;
    const uncompressed = buffer.readUInt32LE(offset + 24);
    if (uncompressed === 0xffffffff) return null; // zip64
    totalUncompressedBytes += uncompressed;
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const name = buffer.toString("utf-8", offset + 46, offset + 46 + nameLength);
    if (name === "xl/workbook.xml") hasWorkbook = true;
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return { entryCount, totalUncompressedBytes, hasWorkbook };
}

// Un .xlsx de verdad es un zip con xl/workbook.xml dentro y un tamaño
// expandido acotado; un zip cualquiera renombrado no pasa.
export function isValidXlsx(
  buffer: Buffer,
  maxUncompressedBytes: number,
  maxEntries = 1000,
): boolean {
  const zip = inspectZip(buffer);
  return (
    zip !== null &&
    zip.hasWorkbook &&
    zip.entryCount <= maxEntries &&
    zip.totalUncompressedBytes <= maxUncompressedBytes
  );
}
