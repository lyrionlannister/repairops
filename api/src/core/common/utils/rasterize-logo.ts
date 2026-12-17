import sharp from "sharp";

// Logo del local (OWASP B5): solo data-URI de imagen de la lista blanca
// (PNG, JPEG, WebP, SVG), con tamaño máximo y re-codificado SIEMPRE a PNG
// al guardarlo. Antes cualquier texto quedaba guardado tal cual y se
// servía a todo el tenant en la app y en los PDFs; ahora lo que se guarda
// es un PNG generado por el servidor a partir de una imagen válida, sin
// metadatos ni contenido activo del archivo original. De paso resuelve el
// gotcha original: @react-pdf/renderer no embebe SVG de forma confiable.
export const LOGO_MAX_BYTES = 256 * 1024;
const LOGO_MAX_DIMENSION = 1024;
// Tope de píxeles de entrada: una imagen chica en bytes puede expandir a
// gigapíxeles al decodificar (zip bomb de imagen).
const LOGO_MAX_INPUT_PIXELS = 4096 * 4096;

const ALLOWED_MIME_TO_FORMAT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

export class LogoValidationError extends Error {}

const DATA_URI_RE = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/;

function hasExpectedMagicBytes(format: string, buffer: Buffer): boolean {
  switch (format) {
    case "png":
      return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "webp":
      return (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "svg": {
      const text = buffer.toString("utf8", 0, Math.min(buffer.length, 4096));
      return /<svg[\s>]/i.test(text);
    }
    default:
      return false;
  }
}

export async function normalizeLogoDataUri(dataUri: string): Promise<string> {
  const match = DATA_URI_RE.exec(dataUri.trim());
  if (!match) {
    throw new LogoValidationError(
      "El logo debe ser una imagen PNG, JPEG, WebP o SVG (data URI en base64)",
    );
  }
  const mime = match[1].trim().toLowerCase();
  const format = ALLOWED_MIME_TO_FORMAT[mime];
  if (!format) {
    throw new LogoValidationError(
      `Tipo de logo no permitido (${mime}): usa PNG, JPEG, WebP o SVG`,
    );
  }
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > LOGO_MAX_BYTES) {
    throw new LogoValidationError(
      `El logo debe pesar como máximo ${Math.floor(LOGO_MAX_BYTES / 1024)} KB`,
    );
  }
  if (!hasExpectedMagicBytes(format, buffer)) {
    throw new LogoValidationError("El archivo del logo no es una imagen válida de ese tipo");
  }
  if (format === "svg") {
    const text = buffer.toString("utf8");
    // Un SVG con script o referencias externas no es un logo: es contenido
    // activo. Al rasterizar no se ejecutaría, pero se rechaza de entrada.
    if (/<script/i.test(text) || /javascript:/i.test(text) || /(?:xlink:href|href)\s*=\s*["'](?:https?:|file:)/i.test(text)) {
      throw new LogoValidationError("El logo SVG no puede llevar scripts ni referencias externas");
    }
  }

  let pngBuffer: Buffer;
  try {
    const image = sharp(buffer, { limitInputPixels: LOGO_MAX_INPUT_PIXELS });
    const metadata = await image.metadata();
    if (metadata.format !== format) {
      throw new LogoValidationError("El archivo del logo no es una imagen válida de ese tipo");
    }
    pngBuffer = await image
      .resize({
        width: LOGO_MAX_DIMENSION,
        height: LOGO_MAX_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
  } catch (error) {
    if (error instanceof LogoValidationError) throw error;
    throw new LogoValidationError("El archivo del logo no es una imagen válida de ese tipo");
  }
  return `data:image/png;base64,${pngBuffer.toString("base64")}`;
}
