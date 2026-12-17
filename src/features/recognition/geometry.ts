/**
 * Layout helpers: straighten a slightly tilted photo and group recognised lines into printed
 * rows, so a label on the left and a value on the right end up in the same row.
 */
import { cleanText } from './text';
import type { OcrLine, OcrResult } from './types';

/** A line in straightened pixel space. */
export type PlacedLine = {
  line: OcrLine;
  text: string;
  left: number;
  right: number;
  centerY: number;
  /** Text height in pixels with the tilt taken out. */
  height: number;
  confidence: number;
};

export type Row = {
  items: PlacedLine[];
  centerY: number;
  height: number;
  text: string;
};

/** Engines without a score (or Vision's coarse 0.3/0.5 steps) still read most text right. */
export function lineConfidence(line: OcrLine): number {
  if (line.confidence == null || !Number.isFinite(line.confidence)) return 0.8;
  return Math.min(1, Math.max(0.3, line.confidence));
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The tilt of the photo in degrees: the median baseline angle of the longer lines. */
export function skewAngle(ocr: OcrResult): number {
  const angles = ocr.lines
    .filter((l) => l.angle != null && Math.abs(l.angle) < 20 && l.text.length >= 4)
    .map((l) => l.angle!);
  return median(angles);
}

/** Place every line in pixel space, rotated back by the photo's tilt. */
export function placeLines(ocr: OcrResult): PlacedLine[] {
  const w = ocr.width > 0 ? ocr.width : 1000;
  const h = ocr.height > 0 ? ocr.height : 1000;
  const theta = (skewAngle(ocr) * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const cx = w / 2;
  const cy = h / 2;
  const rotate = (x: number, y: number) => ({
    x: cx + (x - cx) * cos + (y - cy) * sin,
    y: cy - (x - cx) * sin + (y - cy) * cos,
  });

  return ocr.lines
    .map((line) => {
      const text = cleanText(line.text);
      const x0 = line.box.x * w;
      const x1 = (line.box.x + line.box.width) * w;
      const y0 = line.box.y * h;
      const y1 = (line.box.y + line.box.height) * h;
      const center = rotate((x0 + x1) / 2, (y0 + y1) / 2);
      const boxWidth = x1 - x0;
      // The axis-aligned box of a tilted line is taller than its text.
      const boxHeight = y1 - y0;
      const height = Math.max(boxHeight * 0.3, (boxHeight - Math.abs(boxWidth * sin)) / cos);
      const width = Math.max(1, (boxWidth - Math.abs(boxHeight * sin)) / cos);
      return {
        line,
        text,
        left: center.x - width / 2,
        right: center.x + width / 2,
        centerY: center.y,
        height,
        confidence: lineConfidence(line),
      };
    })
    .filter((p) => p.text.length > 0);
}

/**
 * Group lines into printed rows: two lines share a row when their vertical extents overlap by at
 * least half of the smaller text height. Rows are top to bottom, items left to right.
 */
export function groupRows(ocr: OcrResult, overlap = 0.5): Row[] {
  const placed = placeLines(ocr).sort((a, b) => a.centerY - b.centerY);
  const rows: { items: PlacedLine[]; top: number; bottom: number }[] = [];
  for (const item of placed) {
    const top = item.centerY - item.height / 2;
    const bottom = item.centerY + item.height / 2;
    let best: (typeof rows)[number] | null = null;
    let bestOverlap = 0;
    // Only the last few rows can overlap a line further down the page.
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 4); i--) {
      const row = rows[i]!;
      const rowHeight = row.bottom - row.top;
      const shared = Math.min(bottom, row.bottom) - Math.max(top, row.top);
      const ratio = shared / Math.max(1e-6, Math.min(item.height, rowHeight));
      if (ratio >= overlap && ratio > bestOverlap) {
        best = row;
        bestOverlap = ratio;
      }
    }
    if (best) {
      best.items.push(item);
      // Keep the band at the row's median text, so one tall line doesn't swallow the next row.
      const centers = best.items.map((i) => i.centerY);
      const heights = best.items.map((i) => i.height);
      const c = median(centers);
      const hh = median(heights);
      best.top = c - hh / 2;
      best.bottom = c + hh / 2;
    } else {
      rows.push({ items: [item], top, bottom });
    }
  }
  return rows
    .map((row) => {
      const items = [...row.items].sort((a, b) => a.left - b.left);
      return {
        items,
        centerY: (row.top + row.bottom) / 2,
        height: row.bottom - row.top,
        text: items.map((i) => i.text).join(' '),
      };
    })
    .sort((a, b) => a.centerY - b.centerY);
}

/** Median text height of all lines, in pixels. */
export function medianHeight(lines: PlacedLine[]): number {
  return median(lines.map((l) => l.height));
}

/**
 * Horizontal centre (pixels) of a character range inside a placed line, assuming evenly spaced
 * characters. Good enough to tell which column a number in "Fett 3,5 g 1,1 g" belongs to.
 */
export function charCenterX(item: PlacedLine, start: number, end: number): number {
  const len = Math.max(1, item.text.length);
  const mid = (start + end) / 2 / len;
  return item.left + (item.right - item.left) * mid;
}
