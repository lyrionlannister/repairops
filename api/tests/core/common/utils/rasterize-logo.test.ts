import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  LOGO_MAX_BYTES,
  LogoValidationError,
  normalizeLogoDataUri,
} from "../../../../src/core/common/utils/rasterize-logo.js";

// OWASP B5: lista blanca de tipos, tamaño máximo y re-codificación a PNG.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>`;

const dataUri = (mime: string, buffer: Buffer) =>
  `data:${mime};base64,${buffer.toString("base64")}`;

const makeImage = (format: "png" | "jpeg" | "webp") => {
  const image = sharp({
    create: { width: 20, height: 12, channels: 3, background: { r: 200, g: 30, b: 30 } },
  });
  return image[format]().toBuffer();
};

describe("normalizeLogoDataUri", () => {
  it.each([
    ["image/svg+xml", async () => Buffer.from(SVG)],
    ["image/png", () => makeImage("png")],
    ["image/jpeg", () => makeImage("jpeg")],
    ["image/webp", () => makeImage("webp")],
  ])("acepta %s válido y lo guarda como PNG", async (mime, make) => {
    const result = await normalizeLogoDataUri(dataUri(mime, await make()));
    expect(result.startsWith("data:image/png;base64,")).toBe(true);
    const metadata = await sharp(Buffer.from(result.split(",")[1], "base64")).metadata();
    expect(metadata.format).toBe("png");
    expect(metadata.width).toBeLessThanOrEqual(1024);
  });

  it.each([
    ["data:text/html;base64," + Buffer.from("<script>alert(1)</script>").toString("base64")],
    ["data:application/pdf;base64," + Buffer.from("%PDF-1.4").toString("base64")],
    ["data:image/gif;base64," + Buffer.from("GIF89a").toString("base64")],
    ["https://example.com/logo.png"],
    ["no-es-un-logo"],
    ["data:image/png;base64," + Buffer.from("esto no es un png").toString("base64")],
  ])("rechaza %s", async (value) => {
    await expect(normalizeLogoDataUri(value)).rejects.toBeInstanceOf(LogoValidationError);
  });

  it("rechaza bytes que no coinciden con el tipo declarado", async () => {
    const png = await makeImage("png");
    await expect(normalizeLogoDataUri(dataUri("image/jpeg", png))).rejects.toBeInstanceOf(
      LogoValidationError,
    );
  });

  it("rechaza un logo que pasa el tamaño máximo", async () => {
    const big = Buffer.alloc(LOGO_MAX_BYTES + 1);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(big);
    await expect(normalizeLogoDataUri(dataUri("image/png", big))).rejects.toThrow(/KB/);
  });

  it("rechaza SVG con script o referencias externas", async () => {
    const withScript = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`;
    await expect(
      normalizeLogoDataUri(dataUri("image/svg+xml", Buffer.from(withScript))),
    ).rejects.toBeInstanceOf(LogoValidationError);
    const withExternal = `<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>`;
    await expect(
      normalizeLogoDataUri(dataUri("image/svg+xml", Buffer.from(withExternal))),
    ).rejects.toBeInstanceOf(LogoValidationError);
  });
});
