/**
 * Custom pixel art for a room or cupboard, as stored in `location_art.art` (one row per
 * location; the server caps the JSON at 64 KB, we keep it far below that).
 *
 *   { v: 1, w, h, palette, pixels, stamps, wall?, floor?, wallStyle?, floorStyle? }
 *
 * A scene is always SCENE_W × SCENE_H scene pixels (3:2). `pixels` is an optional picture layer
 * (a photo turned into pixel art): `w × h` cells, row-major, one character per cell indexing
 * `palette` ('0'-'9', 'a'-'v'; '.' = clear, the wall shows through). Whatever its detail, the
 * layer covers the whole scene, so furniture keeps its size. `null` means a plain wall and floor
 * in `wall` / `floor` colours. `stamps` are furniture from the stamp library, placed by id at
 * whole scene pixels and drawn in order (later on top).
 */
import { shade } from '@/theme/color';
import { clipRects, gridRects, offsetRects, type PixelRect } from '@/sprites/rects';

import { spriteRects, spriteSize } from './sprite';
import { stampById } from './stamps';

export const SCENE_W = 48;
export const SCENE_H = 32;
/** First floor row; rows above are wall. */
export const FLOOR_Y = 25;

export const ART_VERSION = 1;
/** Stored JSON limit (the server allows 64 KB). */
export const MAX_ART_BYTES = 32_000;
export const MAX_COLOURS = 32;
export const MAX_STAMPS = 60;
export const MAX_GRID = 128;
export const PIXEL_CODES = '0123456789abcdefghijklmnopqrstuv';
export const CLEAR_PIXEL = '.';

export const wallStyles = ['plain', 'stripes', 'dots', 'tiles', 'brick'] as const;
export const floorStyles = ['planks', 'tiles', 'check', 'carpet'] as const;
export type WallStyle = (typeof wallStyles)[number];
export type FloorStyle = (typeof floorStyles)[number];

export type PlacedStamp = { id: string; x: number; y: number; flip?: boolean };

export type PixelArt = {
  v: 1;
  w: number;
  h: number;
  palette: string[];
  pixels: string | null;
  stamps: PlacedStamp[];
  wall?: string;
  floor?: string;
  wallStyle?: WallStyle;
  floorStyle?: FloorStyle;
};

export const DEFAULT_WALL = '#C9B8FF';
export const DEFAULT_FLOOR = '#B87A4B';

const HEX = /^#[0-9a-f]{6}$/i;

export function blankArt(
  wall: string = DEFAULT_WALL,
  floor: string = DEFAULT_FLOOR,
  wallStyle: WallStyle = 'plain',
  floorStyle: FloorStyle = 'planks',
): PixelArt {
  return {
    v: 1,
    w: SCENE_W,
    h: SCENE_H,
    palette: [],
    pixels: null,
    stamps: [],
    wall,
    floor,
    wallStyle,
    floorStyle,
  };
}

const clampInt = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;

/**
 * Read stored art (object or JSON text). Anything malformed is repaired where that is safe
 * (bad stamps dropped, a broken picture layer removed) or rejected (null).
 */
export function parseArt(raw: unknown): PixelArt | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  if (o.v !== ART_VERSION) return null;
  const w = clampInt(o.w, 1, MAX_GRID, SCENE_W);
  const h = clampInt(o.h, 1, MAX_GRID, SCENE_H);
  const palette = Array.isArray(o.palette)
    ? o.palette
        .filter((c): c is string => typeof c === 'string' && HEX.test(c))
        .slice(0, MAX_COLOURS)
    : [];
  let pixels: string | null = null;
  if (typeof o.pixels === 'string' && o.pixels.length === w * h && palette.length > 0) {
    const allowed = new Set([...PIXEL_CODES.slice(0, palette.length), CLEAR_PIXEL]);
    let ok = true;
    for (const ch of o.pixels) {
      if (!allowed.has(ch)) {
        ok = false;
        break;
      }
    }
    if (ok) pixels = o.pixels;
  }
  const stamps: PlacedStamp[] = [];
  if (Array.isArray(o.stamps)) {
    for (const s of o.stamps.slice(0, MAX_STAMPS)) {
      if (!s || typeof s !== 'object') continue;
      const st = s as Record<string, unknown>;
      if (typeof st.id !== 'string' || st.id.length === 0 || st.id.length > 40) continue;
      stamps.push({
        id: st.id,
        x: clampInt(st.x, -SCENE_W, SCENE_W * 2, 0),
        y: clampInt(st.y, -SCENE_H, SCENE_H * 2, 0),
        ...(st.flip === true ? { flip: true } : {}),
      });
    }
  }
  const art: PixelArt = { v: 1, w, h, palette, pixels, stamps };
  if (typeof o.wall === 'string' && HEX.test(o.wall)) art.wall = o.wall.toUpperCase();
  if (typeof o.floor === 'string' && HEX.test(o.floor)) art.floor = o.floor.toUpperCase();
  if ((wallStyles as readonly unknown[]).includes(o.wallStyle))
    art.wallStyle = o.wallStyle as WallStyle;
  if ((floorStyles as readonly unknown[]).includes(o.floorStyle))
    art.floorStyle = o.floorStyle as FloorStyle;
  return art;
}

/** The JSON object to store: only defined fields, in a stable order. */
export function serialiseArt(art: PixelArt): Record<string, unknown> {
  const out: Record<string, unknown> = {
    v: ART_VERSION,
    w: art.w,
    h: art.h,
    palette: art.palette,
    pixels: art.pixels,
    stamps: art.stamps.map((s) =>
      s.flip ? { id: s.id, x: s.x, y: s.y, flip: true } : { id: s.id, x: s.x, y: s.y },
    ),
  };
  if (art.wall) out.wall = art.wall;
  if (art.floor) out.floor = art.floor;
  if (art.wallStyle) out.wallStyle = art.wallStyle;
  if (art.floorStyle) out.floorStyle = art.floorStyle;
  return out;
}

/** Size of the stored JSON in bytes (it is ASCII, so characters = bytes). */
export function artBytes(art: PixelArt): number {
  return JSON.stringify(serialiseArt(art)).length;
}

/** Encode palette indices (255 = clear) as the `pixels` string. */
export function encodePixels(indices: ArrayLike<number>): string {
  let out = '';
  for (let i = 0; i < indices.length; i += 1) {
    const v = indices[i] ?? 255;
    out += v === 255 ? CLEAR_PIXEL : (PIXEL_CODES[v] ?? CLEAR_PIXEL);
  }
  return out;
}

/** Decode the `pixels` string to palette indices (255 = clear). */
export function decodePixels(pixels: string): Uint8Array {
  const out = new Uint8Array(pixels.length);
  for (let i = 0; i < pixels.length; i += 1) {
    const ch = pixels[i]!;
    const v = PIXEL_CODES.indexOf(ch);
    out[i] = v < 0 ? 255 : v;
  }
  return out;
}

/** Replace the picture layer (or remove it with null). */
export function withPicture(
  art: PixelArt,
  picture: { w: number; h: number; palette: string[]; indices: ArrayLike<number> } | null,
): PixelArt {
  if (!picture) return { ...art, w: SCENE_W, h: SCENE_H, palette: [], pixels: null };
  return {
    ...art,
    w: picture.w,
    h: picture.h,
    palette: picture.palette.slice(0, MAX_COLOURS).map((c) => c.toUpperCase()),
    pixels: encodePixels(picture.indices),
  };
}

// ---------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------

function wallColourAt(style: WallStyle, wall: string, x: number, y: number): string {
  if (y === 0) return shade(wall, -0.22);
  if (y === 1) return shade(wall, -0.1);
  if (y === FLOOR_Y - 2) return shade(wall, 0.35);
  if (y === FLOOR_Y - 1) return shade(wall, -0.28);
  switch (style) {
    case 'stripes':
      return x % 8 < 3 ? shade(wall, 0.12) : wall;
    case 'dots':
      return (y % 6 === 3 && x % 6 === 2) || (y % 6 === 0 && x % 6 === 5) ? shade(wall, 0.3) : wall;
    case 'tiles':
      return x % 6 === 5 || y % 6 === 1 ? shade(wall, -0.1) : wall;
    case 'brick': {
      const row = Math.floor((y - 2) / 4);
      const mortar = (y - 2) % 4 === 3 || (x + (row % 2) * 4) % 8 === 7;
      return mortar ? shade(wall, 0.25) : wall;
    }
    default:
      return wall;
  }
}

function floorColourAt(style: FloorStyle, floor: string, x: number, y: number): string {
  const fy = y - FLOOR_Y;
  if (fy === 0) return shade(floor, -0.3);
  switch (style) {
    case 'tiles':
      return x % 6 === 5 || fy % 3 === 0 ? shade(floor, -0.12) : floor;
    case 'check':
      return (Math.floor(x / 4) + Math.floor((fy - 1) / 3)) % 2 === 0 ? floor : shade(floor, 0.55);
    case 'carpet':
      return (x * 7 + fy * 13) % 11 === 0 ? shade(floor, 0.12) : floor;
    default: {
      // planks: a seam every 2 rows, joints staggered per plank row
      if (fy % 2 === 0) return shade(floor, -0.16);
      const plank = Math.floor(fy / 2);
      return (x + plank * 7) % 14 === 0 ? shade(floor, -0.16) : floor;
    }
  }
}

/** Plain wall and floor behind everything (also behind a picture layer's clear cells). */
export function backgroundRects(art: PixelArt): PixelRect[] {
  const wall = art.wall ?? DEFAULT_WALL;
  const floor = art.floor ?? DEFAULT_FLOOR;
  const ws = art.wallStyle ?? 'plain';
  const fs = art.floorStyle ?? 'planks';
  return gridRects(SCENE_W, SCENE_H, (x, y) =>
    y < FLOOR_Y ? wallColourAt(ws, wall, x, y) : floorColourAt(fs, floor, x, y),
  );
}

export function pictureRects(art: PixelArt): PixelRect[] {
  if (!art.pixels) return [];
  const { w, h, palette, pixels } = art;
  return gridRects(
    w,
    h,
    (x, y) => {
      const ch = pixels[y * w + x] ?? CLEAR_PIXEL;
      if (ch === CLEAR_PIXEL) return null;
      return palette[PIXEL_CODES.indexOf(ch)] ?? null;
    },
    SCENE_W / w,
    SCENE_H / h,
  );
}

export type ArtLayers = {
  /** Everything that never moves, in scene pixels. */
  base: PixelRect[];
  /** Animated stamps, frame A and frame B (empty unless `split`). */
  frameA: PixelRect[];
  frameB: PixelRect[];
  /** Lights: centre and radius in scene pixels. */
  glows: { x: number; y: number; r: number }[];
};

export type DrawOptions = {
  /** Draw night variants (windows show the night sky). */
  night?: boolean;
  /** Put stamps that have a second frame into frameA / frameB instead of base. */
  split?: boolean;
};

/** Draw lists for a whole scene, clipped to SCENE_W × SCENE_H. */
export function drawArt(art: PixelArt, options: DrawOptions = {}): ArtLayers {
  const base: PixelRect[] = [...backgroundRects(art), ...pictureRects(art)];
  const frameA: PixelRect[] = [];
  const frameB: PixelRect[] = [];
  const glows: ArtLayers['glows'] = [];
  for (const placed of art.stamps) {
    const def = stampById(placed.id);
    if (!def) continue;
    const { w, h } = spriteSize(def.sprite);
    const flip = !!placed.flip;
    if (def.mount === 'floor' && placed.y + h <= SCENE_H && placed.y + h > FLOOR_Y) {
      base.push({
        x: placed.x + 1,
        y: placed.y + h,
        w: Math.max(1, w - 2),
        h: 1,
        c: '#000000',
        a: 0.22,
      });
    }
    const frame = options.night && def.sprite.night ? 'night' : 'base';
    if (options.split && def.sprite.alt) {
      frameA.push(...offsetRects(spriteRects(def.sprite, frame, flip), placed.x, placed.y));
      frameB.push(...offsetRects(spriteRects(def.sprite, 'alt', flip), placed.x, placed.y));
    } else {
      base.push(...offsetRects(spriteRects(def.sprite, frame, flip), placed.x, placed.y));
    }
    if (def.glow) {
      glows.push({
        x: placed.x + (flip ? w - 1 - def.glow.x : def.glow.x) + 0.5,
        y: placed.y + def.glow.y + 0.5,
        r: def.glow.r,
      });
    }
  }
  const clip = (rects: PixelRect[]) => clipRects(rects, 0, 0, SCENE_W, SCENE_H);
  return { base: clip(base), frameA: clip(frameA), frameB: clip(frameB), glows };
}

/** Where a stamp would sit by default when added to a scene (centred, on the floor or wall). */
export function dropPosition(stampId: string): { x: number; y: number } {
  const def = stampById(stampId);
  if (!def) return { x: 0, y: 0 };
  const { w, h } = spriteSize(def.sprite);
  const x = Math.round((SCENE_W - w) / 2);
  switch (def.mount) {
    case 'floor':
      return { x, y: Math.min(SCENE_H - h, FLOOR_Y + 3 - h) };
    case 'ceiling':
      return { x, y: 0 };
    case 'surface':
      return { x, y: Math.max(0, FLOOR_Y - 8 - h) };
    default:
      return { x, y: Math.max(1, Math.round((FLOOR_Y - h) / 3)) };
  }
}
