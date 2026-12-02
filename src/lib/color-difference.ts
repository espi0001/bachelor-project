/**
 * Measures how far the product's colour in a generated image is from its colour in the source image.
 * Both inputs are cutouts: PNGs where everything but the product is transparent.
 */

import "server-only";
import sharp from "sharp";

/** Cutouts are shrunk to this many pixels on the longest side first. The average colour barely changes, and it is much faster. */
const SAMPLE_SIZE = 256;

/** Pixels more transparent than this are background or a soft edge, and are left out of the average. */
const MIN_ALPHA = 200;

type Lab = { l: number; a: number; b: number };

/**
 * CIEDE2000 difference between the average colour of the two cutouts' products.
 * Averages in Lab, not RGB, so the result follows how people see colour.
 * Throws if a cutout has no visible product pixels.
 */
export async function colorDifference(sourceCutout: Buffer, generatedCutout: Buffer): Promise<number> {
  const [source, generated] = await Promise.all([averageLab(sourceCutout), averageLab(generatedCutout)]);
  return ciede2000(source, generated);
}

async function averageLab(cutout: Buffer): Promise<Lab> {
  const { data, info } = await sharp(cutout)
    .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: "inside", withoutEnlargement: true })
    // Converts from the file's colour profile (e.g. Display P3 from a phone) to sRGB, which the maths below assumes.
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let l = 0;
  let a = 0;
  let b = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3] < MIN_ALPHA) continue;
    const lab = srgbToLab(data[i], data[i + 1], data[i + 2]);
    l += lab.l;
    a += lab.a;
    b += lab.b;
    count++;
  }
  if (count === 0) throw new Error("The cutout has no visible product pixels");
  return { l: l / count, a: a / count, b: b / count };
}

/** sRGB (0-255) to CIELAB with a D65 white point. */
function srgbToLab(r: number, g: number, b: number): Lab {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** CIEDE2000 colour difference. Formula from Sharma, Wu and Dalal (2005). */
function ciede2000(first: Lab, second: Lab): number {
  const rad = Math.PI / 180;
  const c1 = Math.hypot(first.a, first.b);
  const c2 = Math.hypot(second.a, second.b);
  const cMean7 = ((c1 + c2) / 2) ** 7;
  const g = 0.5 * (1 - Math.sqrt(cMean7 / (cMean7 + 25 ** 7)));
  const a1 = (1 + g) * first.a;
  const a2 = (1 + g) * second.a;
  const cp1 = Math.hypot(a1, first.b);
  const cp2 = Math.hypot(a2, second.b);
  const hue = (bValue: number, aValue: number) => {
    if (bValue === 0 && aValue === 0) return 0;
    const h = Math.atan2(bValue, aValue) / rad;
    return h < 0 ? h + 360 : h;
  };
  const hp1 = hue(first.b, a1);
  const hp2 = hue(second.b, a2);

  const dL = second.l - first.l;
  const dC = cp2 - cp1;
  let dh = 0;
  if (cp1 * cp2 !== 0) {
    dh = hp2 - hp1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dh / 2) * rad);

  const lMean = (first.l + second.l) / 2;
  const cpMean = (cp1 + cp2) / 2;
  let hMean = hp1 + hp2;
  if (cp1 * cp2 !== 0) {
    if (Math.abs(hp1 - hp2) <= 180) hMean /= 2;
    else hMean = hp1 + hp2 < 360 ? (hMean + 360) / 2 : (hMean - 360) / 2;
  }

  const t =
    1 -
    0.17 * Math.cos((hMean - 30) * rad) +
    0.24 * Math.cos(2 * hMean * rad) +
    0.32 * Math.cos((3 * hMean + 6) * rad) -
    0.2 * Math.cos((4 * hMean - 63) * rad);
  const sl = 1 + (0.015 * (lMean - 50) ** 2) / Math.sqrt(20 + (lMean - 50) ** 2);
  const sc = 1 + 0.045 * cpMean;
  const sh = 1 + 0.015 * cpMean * t;
  const cpMean7 = cpMean ** 7;
  const rt =
    -2 * Math.sqrt(cpMean7 / (cpMean7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hMean - 275) / 25) ** 2)) * rad);

  return Math.sqrt(
    (dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh),
  );
}
