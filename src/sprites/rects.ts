/**
 * Pixel art as a list of filled rectangles in art pixels ("draw lists"). Everything the house
 * and the room art draw goes through this one shape, so the Skia renderer (native) and the SVG
 * renderer (web) stay identical and pure code can build and test scenes.
 */

export type PixelRect = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** #RRGGBB */
  c: string;
  /** Opacity 0..1 (default 1). */
  a?: number;
};

/**
 * Rectangles for a grid of colours: horizontal runs first, then runs stacked straight on top of
 * each other merge into taller rectangles. `colourAt` returns null for a transparent pixel.
 */
export function gridRects(
  width: number,
  height: number,
  colourAt: (x: number, y: number) => string | null,
  scaleX = 1,
  scaleY = 1,
  ox = 0,
  oy = 0,
): PixelRect[] {
  const out: PixelRect[] = [];
  // Open rectangles keyed by "x:w:c", extended downwards while the next row repeats the run.
  let open = new Map<string, PixelRect>();
  for (let y = 0; y < height; y += 1) {
    const next = new Map<string, PixelRect>();
    let x = 0;
    while (x < width) {
      const c = colourAt(x, y);
      let end = x + 1;
      while (end < width && colourAt(end, y) === c) end += 1;
      if (c !== null) {
        const key = `${x}:${end - x}:${c}`;
        const above = open.get(key);
        if (above) {
          above.h += scaleY;
          next.set(key, above);
          open.delete(key);
        } else {
          const rect = {
            x: ox + x * scaleX,
            y: oy + y * scaleY,
            w: (end - x) * scaleX,
            h: scaleY,
            c,
          };
          out.push(rect);
          next.set(key, rect);
        }
      }
      x = end;
    }
    open = next;
  }
  return out;
}

/** Move a draw list. */
export function offsetRects(rects: readonly PixelRect[], dx: number, dy: number): PixelRect[] {
  if (dx === 0 && dy === 0) return rects.slice();
  return rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy }));
}

/** Cut a draw list to a box; rectangles fully outside are dropped. */
export function clipRects(
  rects: readonly PixelRect[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): PixelRect[] {
  const out: PixelRect[] = [];
  for (const r of rects) {
    const ax = Math.max(x0, r.x);
    const ay = Math.max(y0, r.y);
    const bx = Math.min(x1, r.x + r.w);
    const by = Math.min(y1, r.y + r.h);
    if (bx <= ax || by <= ay) continue;
    out.push(
      ax === r.x && ay === r.y && bx === r.x + r.w && by === r.y + r.h
        ? r
        : { ...r, x: ax, y: ay, w: bx - ax, h: by - ay },
    );
  }
  return out;
}

/** Mirror a draw list horizontally inside a box `width` wide. */
export function flipRects(rects: readonly PixelRect[], width: number): PixelRect[] {
  return rects.map((r) => ({ ...r, x: width - r.x - r.w }));
}

/** Multiply the opacity of every rectangle. */
export function fadeRects(rects: readonly PixelRect[], alpha: number): PixelRect[] {
  return rects.map((r) => ({ ...r, a: (r.a ?? 1) * alpha }));
}

/** Bounding box of a draw list ({0,0,0,0} when empty). */
export function rectBounds(rects: readonly PixelRect[]) {
  if (rects.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Parse #RRGGBB into channels. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const v = m?.[1] ? parseInt(m[1], 16) : 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** Linear mix of two #RRGGBB colours (t = 0 gives a, 1 gives b). */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}
