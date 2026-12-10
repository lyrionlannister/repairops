const MAX_SIDE = 320;
const CONTENT_THRESHOLD = 40;
const PADDING_RATIO = 0.04;
// Por encima de este tono (0 = trazo, 1 = papel) se imprime blanco puro: los
// grises claros (degradados, reflejos) en térmica salen como puntos sueltos.
const PAPER_CUTOFF = 0.7;
const INK_GAMMA = 1.5;

const luminanceOnWhite = (data: Uint8ClampedArray, i: number): number => {
  const alpha = data[i + 3] / 255;
  const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return lum * alpha + 255 * (1 - alpha);
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 255;
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo cargar el logo"));
    img.src = src;
  });

// Una térmica solo imprime negro: un logo con fondo oscuro salía como un
// cuadro negro con el dibujo diminuto. Se toma el fondo del borde de la
// imagen; si es oscuro se invierte (fondo blanco, trazo negro), se recorta
// el margen vacío y se estira el contraste a escala de grises.
export async function prepareThermalLogo(src: string): Promise<string> {
  const img = await loadImage(src);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const ctx = source.getContext("2d", { willReadFrequently: true });
  if (!ctx) return src;
  ctx.drawImage(img, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  const border: number[] = [];
  for (let x = 0; x < width; x++) {
    border.push(luminanceOnWhite(data, x * 4), luminanceOnWhite(data, ((height - 1) * width + x) * 4));
  }
  for (let y = 0; y < height; y++) {
    border.push(luminanceOnWhite(data, y * width * 4), luminanceOnWhite(data, (y * width + width - 1) * 4));
  }
  const background = median(border);
  const invert = background < 128;
  const paper = invert ? 255 - background : background;

  const tone = new Float32Array(width * height);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let darkest = paper;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const lum = luminanceOnWhite(data, p * 4);
      const value = invert ? 255 - lum : lum;
      tone[p] = value;
      if (Math.abs(value - paper) > CONTENT_THRESHOLD) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        darkest = Math.min(darkest, value);
      }
    }
  }
  if (maxX < 0) return src;

  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * PADDING_RATIO);
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  const out = document.createElement("canvas");
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext("2d");
  if (!outCtx) return src;
  const result = outCtx.createImageData(cropW, cropH);
  const range = Math.max(1, paper - darkest);
  for (let y = 0; y < cropH; y++) {
    for (let x = 0; x < cropW; x++) {
      const value = tone[(y + minY) * width + (x + minX)];
      const t = Math.max(0, Math.min(1, (value - darkest) / range));
      const stretched = t >= PAPER_CUTOFF ? 255 : Math.round((t / PAPER_CUTOFF) ** INK_GAMMA * 255);
      const o = (y * cropW + x) * 4;
      result.data[o] = stretched;
      result.data[o + 1] = stretched;
      result.data[o + 2] = stretched;
      result.data[o + 3] = 255;
    }
  }
  outCtx.putImageData(result, 0, 0);
  return out.toDataURL("image/png");
}
