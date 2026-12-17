/**
 * Hand-authored pixel sprites: string grids, one character per pixel, coloured from one shared
 * palette so every stamp and decoration looks like it belongs to the same set. '.' is clear.
 */
import { flipRects, gridRects, type PixelRect } from '@/sprites/rects';

export const SPRITE_PALETTE: Readonly<Record<string, string>> = {
  k: '#1B1530', // outline ink
  w: '#FFFDF5', // white
  W: '#D9DCE8', // light grey
  g: '#A3A9C2', // grey
  G: '#5F6684', // dark grey
  r: '#F0524F', // red
  R: '#B0343C', // dark red
  o: '#FF9E3D', // orange
  y: '#FFD84A', // yellow
  Y: '#FFF3A8', // pale yellow (light)
  e: '#F5E6C8', // cream
  n: '#E3A86C', // light wood
  b: '#B8733F', // wood
  B: '#74442A', // dark wood
  l: '#62D26F', // leaf
  L: '#2E9150', // dark leaf
  m: '#7FF0D0', // mint
  c: '#5CCBF5', // cyan
  C: '#3182E0', // blue
  d: '#253E99', // deep blue
  z: '#C8EEFF', // glass
  p: '#FF94BF', // pink
  P: '#C45CDB', // purple
  v: '#BBA2FF', // lilac
  s: '#FFB27A', // peach
  S: '#D9A577', // tan
  t: '#2CB6A3', // teal
  T: '#1D7F74', // dark teal
  x: '#000000', // pure shadow (used with opacity)
};

export type Sprite = {
  grid: readonly string[];
  /** Second animation frame (same size), shown alternately where the scene animates. */
  alt?: readonly string[];
  /** Night version (same size), e.g. a window showing the night sky. */
  night?: readonly string[];
};

export type SpriteFrame = 'base' | 'alt' | 'night';

export function spriteSize(sprite: Sprite): { w: number; h: number } {
  return { w: sprite.grid[0]?.length ?? 0, h: sprite.grid.length };
}

const cache = new WeakMap<Sprite, Map<string, PixelRect[]>>();

/** The sprite's rectangles at (0,0), optionally mirrored. Cached per sprite, frame and flip. */
export function spriteRects(
  sprite: Sprite,
  frame: SpriteFrame = 'base',
  flip = false,
): PixelRect[] {
  let byKey = cache.get(sprite);
  if (!byKey) {
    byKey = new Map();
    cache.set(sprite, byKey);
  }
  const key = `${frame}:${flip ? 1 : 0}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const grid =
    (frame === 'alt' ? sprite.alt : frame === 'night' ? sprite.night : null) ?? sprite.grid;
  const { w, h } = spriteSize(sprite);
  let rects = gridRects(w, h, (x, y) => {
    const ch = grid[y]?.[x] ?? '.';
    return ch === '.' ? null : (SPRITE_PALETTE[ch] ?? null);
  });
  if (flip) rects = flipRects(rects, w);
  byKey.set(key, rects);
  return rects;
}
