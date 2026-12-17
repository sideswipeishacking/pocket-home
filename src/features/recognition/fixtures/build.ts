/**
 * Builds OCR results the way the phone's text reader returns them (normalised boxes, top-left
 * origin, one entry per printed line), so the rules can be tested without photos. Products,
 * brands and receipts in the fixtures are invented.
 */
import type { OcrResult } from '../types';

export type Place = {
  text: string;
  x: number;
  y: number;
  /** Text height, normalised to the image height. */
  h: number;
  w?: number;
  c?: number;
  block?: number;
};

/** Average character width relative to the text height. */
const CHAR = 0.52;

export function ocr(lines: Place[], size: { width?: number; height?: number } = {}): OcrResult {
  const width = size.width ?? 900;
  const height = size.height ?? 1200;
  return {
    width,
    height,
    engine: 'fixture',
    lines: lines.map((l) => ({
      text: l.text,
      box: {
        x: l.x,
        y: l.y,
        width: l.w ?? Math.min(0.99 - l.x, (l.text.length * CHAR * l.h * height) / width),
        height: l.h,
      },
      confidence: l.c ?? 0.95,
      angle: 0,
      block: l.block ?? null,
    })),
  };
}

/** Lines stacked down a column, like a paragraph. */
export function column(
  texts: string[],
  o: { x: number; y: number; h: number; gap?: number; c?: number; block?: number },
): Place[] {
  return texts.map((text, i) => ({
    text,
    x: o.x,
    y: o.y + i * o.h * (1 + (o.gap ?? 0.35)),
    h: o.h,
    c: o.c,
    block: o.block,
  }));
}

/** Table rows: cell i at x[i]; empty cells are left out (as the reader would). */
export function table(
  rows: string[][],
  o: { x: number[]; y: number; h: number; gap?: number; c?: number; jitter?: number },
): Place[] {
  const out: Place[] = [];
  rows.forEach((cells, r) => {
    const y = o.y + r * o.h * (1 + (o.gap ?? 0.5));
    cells.forEach((text, i) => {
      if (!text) return;
      // Right-hand cells sit a little higher or lower than the label, as on a real photo.
      const shift = i > 0 && o.jitter ? (i % 2 ? 1 : -1) * o.jitter * o.h : 0;
      out.push({ text, x: o.x[i] ?? o.x[o.x.length - 1]!, y: y + shift, h: o.h, c: o.c });
    });
  });
  return out;
}

/** The same photo taken at a tilt: each box becomes the upright box around the rotated line. */
export function tilt(result: OcrResult, degrees: number): OcrResult {
  const t = (degrees * Math.PI) / 180;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const W = result.width;
  const H = result.height;
  return {
    ...result,
    lines: result.lines.map((l) => {
      const w = l.box.width * W;
      const h = l.box.height * H;
      const cx = (l.box.x + l.box.width / 2) * W - W / 2;
      const cy = (l.box.y + l.box.height / 2) * H - H / 2;
      const rx = cx * cos - cy * sin + W / 2;
      const ry = cx * sin + cy * cos + H / 2;
      const bw = w * Math.abs(cos) + h * Math.abs(sin);
      const bh = w * Math.abs(sin) + h * Math.abs(cos);
      return {
        ...l,
        angle: degrees,
        box: { x: (rx - bw / 2) / W, y: (ry - bh / 2) / H, width: bw / W, height: bh / H },
      };
    }),
  };
}

/** A blurry photo: every line read with lower confidence. */
export function blur(result: OcrResult, confidence: number): OcrResult {
  return { ...result, lines: result.lines.map((l) => ({ ...l, confidence })) };
}

/** Engines don't return lines in reading order: a fixed, seeded shuffle. */
export function shuffle(result: OcrResult, seed = 7): OcrResult {
  let s = seed;
  const random = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const lines = [...result.lines];
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [lines[i], lines[j]] = [lines[j]!, lines[i]!];
  }
  return { ...result, lines };
}

/** Replace text in the lines (OCR misreads). */
export function misread(result: OcrResult, changes: Record<string, string>): OcrResult {
  return {
    ...result,
    lines: result.lines.map((l) => ({ ...l, text: changes[l.text] ?? l.text })),
  };
}
