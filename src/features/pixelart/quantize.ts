/**
 * Photo → pixel art, the pure part: crop to the scene's shape, shrink with a box filter, give
 * the colours a little extra pop, then reduce them to a small palette with median cut. No
 * platform code here; decoding the photo lives in photo.ts / photo.web.ts.
 */
import { rgbToHex } from '@/sprites/rects';

export type Rgb = Uint8Array; // r, g, b per pixel

/** Grid sizes offered by the detail slider (all 3:2, like the scene). */
export const DETAIL_STEPS = [
  { w: 24, h: 16, label: 'Chunky' },
  { w: 36, h: 24, label: 'Low' },
  { w: 48, h: 32, label: 'Medium' },
  { w: 72, h: 48, label: 'High' },
  { w: 96, h: 64, label: 'Fine' },
] as const;

export const MIN_COLOURS = 4;
export const MAX_PHOTO_COLOURS = 16;

/** The centred source rectangle with the target's aspect ratio ("cover"). */
export function coverCrop(
  srcW: number,
  srcH: number,
  aspect: number,
): { x: number; y: number; w: number; h: number } {
  if (srcW <= 0 || srcH <= 0) return { x: 0, y: 0, w: 0, h: 0 };
  if (srcW / srcH > aspect) {
    const w = Math.round(srcH * aspect);
    return { x: Math.floor((srcW - w) / 2), y: 0, w, h: srcH };
  }
  const h = Math.round(srcW / aspect);
  return { x: 0, y: Math.floor((srcH - h) / 2), w: srcW, h };
}

/**
 * Shrink RGBA (or RGB) pixels by averaging every source pixel that falls in each target cell.
 * Transparent pixels count as white (a photo with alpha is rare, but a PNG can have it).
 */
export function boxDownscale(
  src: ArrayLike<number>,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  channels: 3 | 4 = 4,
): Rgb {
  const out = new Uint8Array(dstW * dstH * 3);
  for (let dy = 0; dy < dstH; dy += 1) {
    const y0 = Math.floor((dy * srcH) / dstH);
    const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * srcH) / dstH));
    for (let dx = 0; dx < dstW; dx += 1) {
      const x0 = Math.floor((dx * srcW) / dstW);
      const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * srcW) / dstW));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = y0; y < y1 && y < srcH; y += 1) {
        for (let x = x0; x < x1 && x < srcW; x += 1) {
          const i = (y * srcW + x) * channels;
          const a = channels === 4 ? (src[i + 3] ?? 255) / 255 : 1;
          r += (src[i] ?? 0) * a + 255 * (1 - a);
          g += (src[i + 1] ?? 0) * a + 255 * (1 - a);
          b += (src[i + 2] ?? 0) * a + 255 * (1 - a);
          n += 1;
        }
      }
      const o = (dy * dstW + dx) * 3;
      out[o] = Math.round(r / Math.max(1, n));
      out[o + 1] = Math.round(g / Math.max(1, n));
      out[o + 2] = Math.round(b / Math.max(1, n));
    }
  }
  return out;
}

/** Push saturation and contrast a little: pixel art reads better a bit bolder than life. */
export function enhance(rgb: Rgb, saturation = 1.25, contrast = 1.08): Rgb {
  const out = new Uint8Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i]!;
    const g = rgb[i + 1]!;
    const b = rgb[i + 2]!;
    const grey = 0.299 * r + 0.587 * g + 0.114 * b;
    for (let c = 0; c < 3; c += 1) {
      const v = rgb[i + c]!;
      const saturated = grey + (v - grey) * saturation;
      out[i + c] = Math.max(0, Math.min(255, Math.round((saturated - 128) * contrast + 128)));
    }
  }
  return out;
}

type Box = { start: number; end: number };

/**
 * Median cut: split the pixel set along its widest colour channel at the median until there are
 * `colours` boxes; each box's average becomes a palette entry. Returns RGB triplets, darkest
 * first, without duplicates.
 */
export function medianCut(rgb: Rgb, colours: number): [number, number, number][] {
  const count = Math.floor(rgb.length / 3);
  if (count === 0 || colours < 1) return [];
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) order[i] = i;
  const boxes: Box[] = [{ start: 0, end: count }];

  const range = (box: Box) => {
    const min = [255, 255, 255];
    const max = [0, 0, 0];
    for (let i = box.start; i < box.end; i += 1) {
      const p = order[i]! * 3;
      for (let c = 0; c < 3; c += 1) {
        const v = rgb[p + c]!;
        if (v < min[c]!) min[c] = v;
        if (v > max[c]!) max[c] = v;
      }
    }
    const spans = [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!];
    const channel =
      spans[0]! >= spans[1]! && spans[0]! >= spans[2]! ? 0 : spans[1]! >= spans[2]! ? 1 : 2;
    return { channel, span: spans[channel]! };
  };

  while (boxes.length < colours) {
    // Split the box whose widest channel span, weighted by how many pixels it holds, is largest.
    let best = -1;
    let bestScore = 0;
    let bestChannel = 0;
    boxes.forEach((box, i) => {
      if (box.end - box.start < 2) return;
      const { channel, span } = range(box);
      const score = span * Math.sqrt(box.end - box.start);
      if (span > 0 && score > bestScore) {
        best = i;
        bestScore = score;
        bestChannel = channel;
      }
    });
    if (best < 0) break;
    const box = boxes[best]!;
    const slice = Array.from(order.subarray(box.start, box.end)).sort(
      (a, b) => rgb[a * 3 + bestChannel]! - rgb[b * 3 + bestChannel]!,
    );
    order.set(slice, box.start);
    // Cut at the median, moved to the nearest place where the value changes, so pixels of one
    // colour always stay in one box.
    const value = (i: number) => rgb[order[i]! * 3 + bestChannel]!;
    const half = box.start + Math.floor((box.end - box.start) / 2);
    let mid = -1;
    for (let d = 0; d < box.end - box.start && mid < 0; d += 1) {
      for (const i of [half - d, half + d]) {
        if (i > box.start && i < box.end && value(i - 1) !== value(i)) {
          mid = i;
          break;
        }
      }
    }
    if (mid < 0) break;
    boxes.splice(best, 1, { start: box.start, end: mid }, { start: mid, end: box.end });
  }

  const palette: [number, number, number][] = [];
  const seen = new Set<number>();
  for (const box of boxes) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = box.start; i < box.end; i += 1) {
      const p = order[i]! * 3;
      r += rgb[p]!;
      g += rgb[p + 1]!;
      b += rgb[p + 2]!;
    }
    const n = box.end - box.start;
    const colour: [number, number, number] = [
      Math.round(r / n),
      Math.round(g / n),
      Math.round(b / n),
    ];
    const key = (colour[0] << 16) | (colour[1] << 8) | colour[2];
    if (seen.has(key)) continue;
    seen.add(key);
    palette.push(colour);
  }
  const luma = (c: [number, number, number]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return palette.sort((a, b) => luma(a) - luma(b));
}

/** Index of the nearest palette colour for every pixel (perceptually weighted RGB distance). */
export function mapToPalette(rgb: Rgb, palette: readonly (readonly number[])[]): Uint8Array {
  const count = Math.floor(rgb.length / 3);
  const out = new Uint8Array(count);
  const cache = new Map<number, number>();
  for (let i = 0; i < count; i += 1) {
    const r = rgb[i * 3]!;
    const g = rgb[i * 3 + 1]!;
    const b = rgb[i * 3 + 2]!;
    const key = (r << 16) | (g << 8) | b;
    const hit = cache.get(key);
    if (hit !== undefined) {
      out[i] = hit;
      continue;
    }
    let best = 0;
    let bestDistance = Infinity;
    palette.forEach((c, index) => {
      const dr = r - c[0]!;
      const dg = g - c[1]!;
      const db = b - c[2]!;
      const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < bestDistance) {
        bestDistance = d;
        best = index;
      }
    });
    cache.set(key, best);
    out[i] = best;
  }
  return out;
}

export type QuantizedPicture = { w: number; h: number; palette: string[]; indices: Uint8Array };

/**
 * The whole pipeline from decoded RGBA pixels (already cropped to 3:2 or not) to a palette and
 * indices at `gridW × gridH` with at most `colours` colours.
 */
export function pixelate(
  rgba: ArrayLike<number>,
  srcW: number,
  srcH: number,
  gridW: number,
  gridH: number,
  colours: number,
  options: { vivid?: boolean } = {},
): QuantizedPicture {
  const crop = coverCrop(srcW, srcH, gridW / gridH);
  // Copy the crop out (cheap: the decoder already shrank the photo to a few hundred pixels).
  const cropped = new Uint8Array(crop.w * crop.h * 4);
  for (let y = 0; y < crop.h; y += 1) {
    for (let x = 0; x < crop.w; x += 1) {
      const s = ((crop.y + y) * srcW + crop.x + x) * 4;
      const d = (y * crop.w + x) * 4;
      cropped[d] = rgba[s] ?? 0;
      cropped[d + 1] = rgba[s + 1] ?? 0;
      cropped[d + 2] = rgba[s + 2] ?? 0;
      cropped[d + 3] = rgba[s + 3] ?? 255;
    }
  }
  let rgb = boxDownscale(cropped, crop.w, crop.h, gridW, gridH, 4);
  if (options.vivid !== false) rgb = enhance(rgb);
  const n = Math.max(MIN_COLOURS, Math.min(MAX_PHOTO_COLOURS, Math.round(colours)));
  const triplets = medianCut(rgb, n);
  return {
    w: gridW,
    h: gridH,
    palette: triplets.map(([r, g, b]) => rgbToHex(r, g, b)),
    indices: mapToPalette(rgb, triplets),
  };
}
