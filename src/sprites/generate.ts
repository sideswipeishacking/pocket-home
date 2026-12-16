/**
 * Procedural product sprites: a pure, deterministic function of (seed, template, accent).
 *
 * - The seed is FNV-1a 32 of the normalised product key (see hash.ts) and drives a mulberry32
 *   PRNG; every random choice below comes from that PRNG, never from Math.random.
 * - 16x16 logical grid. Renderers scale by whole numbers only (nearest neighbour).
 * - Silhouette from the template, two-tone fill from the category accent, a 1px navy outline,
 *   a seeded label stripe and at most two accent pixels.
 */
import { colors } from '@/theme/tokens';
import { shade } from '@/theme/color';

import { mulberry32, nextInt } from './hash';
import { SPRITE_SIZE, templates, type TemplateName } from './templates';

/** Palette slots. Index 0 is transparent. */
export const Pixel = {
  empty: 0,
  outline: 1,
  base: 2,
  shade: 3,
  label: 4,
  accent: 5,
  cap: 6,
} as const;

export type Sprite = {
  seed: number;
  template: TemplateName;
  /** Row-major palette indices, SPRITE_SIZE * SPRITE_SIZE entries. */
  pixels: readonly number[];
  /** Colour per palette slot; slot 0 is 'transparent'. */
  palette: readonly string[];
};

const LABEL_COLOURS = ['#FFF3E2', '#FFB27A', '#B79CFF', '#6FE3C4', '#57C8F2', '#161E42'] as const;
const ACCENT_COLOURS = ['#FF7A8A', '#FFB27A', '#6FE3C4', '#B79CFF', '#57C8F2', '#FFF3E2'] as const;
const CAP_COLOURS = ['#FF7A8A', '#57C8F2', '#6FE3C4', '#FFB27A', '#B79CFF', '#A9B2D6'] as const;

type Options = {
  seed: number;
  /** Category accent, '#RRGGBB'. */
  accent: string;
  /** Use this silhouette. Otherwise one of `templates` is picked from the seed. */
  template?: TemplateName;
  templates?: readonly TemplateName[];
};

function pick<T>(random: () => number, items: readonly T[], avoid: readonly T[] = []): T {
  const allowed = items.filter((item) => !avoid.includes(item));
  const pool = allowed.length > 0 ? allowed : items;
  return pool[nextInt(random, 0, pool.length - 1)] as T;
}

/** The template a product gets when none is stored: chosen from its category by seed. */
export function templateForSeed(seed: number, choices: readonly TemplateName[]): TemplateName {
  const random = mulberry32(seed);
  return pick(random, choices.length > 0 ? choices : ['box']);
}

export function generateSprite({
  seed,
  accent,
  template,
  templates: choices = [],
}: Options): Sprite {
  const random = mulberry32(seed);
  // First draw: the template (kept even when a template is given, so later draws don't shift).
  const seededTemplate = pick(random, choices.length > 0 ? choices : (['box'] as const));
  const name = template ?? seededTemplate;
  const { mask, labelRows } = templates[name];

  const base = accent.toUpperCase();
  const baseShade = shade(base, -0.32);
  const label = pick(random, LABEL_COLOURS, [base]);
  const accentColour = pick(random, ACCENT_COLOURS, [base, label]);
  const cap = pick(random, CAP_COLOURS, [base]);
  const splitRatio = 0.55 + random() * 0.2;
  const labelStart = nextInt(random, labelRows[0], labelRows[1] - 1);
  const labelEnd = Math.min(labelRows[1], labelStart + nextInt(random, 1, 2));
  const accentCount = nextInt(random, 0, 2);

  const size = SPRITE_SIZE;
  const pixels = new Array<number>(size * size).fill(Pixel.empty);
  const at = (x: number, y: number) => mask[y]?.[x] ?? '.';

  for (let y = 0; y < size; y += 1) {
    const rowMask = mask[y] ?? '';
    const bodyXs = [...rowMask].flatMap((char, x) => (char === '#' ? [x] : []));
    const minX = bodyXs.length ? Math.min(...bodyXs) : 0;
    const maxX = bodyXs.length ? Math.max(...bodyXs) : 0;
    const split = minX + Math.floor((maxX - minX) * splitRatio);
    for (let x = 0; x < size; x += 1) {
      const char = at(x, y);
      if (char === 'c') pixels[y * size + x] = Pixel.cap;
      else if (char === '#') {
        const inLabel = y >= labelStart && y <= labelEnd;
        pixels[y * size + x] = inLabel ? Pixel.label : x > split ? Pixel.shade : Pixel.base;
      }
    }
  }

  // At most two accent pixels, inside the label stripe and away from its edges where possible.
  const labelCells: number[] = [];
  for (let y = labelStart; y <= labelEnd; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      if (pixels[y * size + x] === Pixel.label && at(x - 1, y) === '#' && at(x + 1, y) === '#') {
        labelCells.push(y * size + x);
      }
    }
  }
  for (let i = 0; i < accentCount && labelCells.length > 0; i += 1) {
    const index = labelCells.splice(nextInt(random, 0, labelCells.length - 1), 1)[0];
    if (index !== undefined) pixels[index] = Pixel.accent;
  }

  // 1px navy outline around the silhouette (outside it, so caps and rims stay visible).
  const filled = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < size && y < size && at(x, y) !== '.';
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (filled(x, y)) continue;
      if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) {
        pixels[y * size + x] = Pixel.outline;
      }
    }
  }

  return {
    seed,
    template: name,
    pixels,
    palette: ['transparent', colors.outline, base, baseShade, label, accentColour, cap],
  };
}

export type PixelRun = { x: number; y: number; width: number; colour: string };

/** Horizontal runs of equal colour, so renderers draw a few rects instead of 256. */
export function spriteRuns(sprite: Sprite): PixelRun[] {
  const runs: PixelRun[] = [];
  const size = SPRITE_SIZE;
  for (let y = 0; y < size; y += 1) {
    let x = 0;
    while (x < size) {
      const value = sprite.pixels[y * size + x] ?? 0;
      let end = x + 1;
      while (end < size && sprite.pixels[y * size + end] === value) end += 1;
      if (value !== Pixel.empty) {
        runs.push({ x, y, width: end - x, colour: sprite.palette[value] ?? colors.outline });
      }
      x = end;
    }
  }
  return runs;
}

/** ASCII rendering of the grid, used by the snapshot tests and handy when debugging. */
export function spriteToAscii(sprite: Sprite): string {
  const glyph = ['.', 'o', '#', '=', 'L', '*', 'c'];
  const lines: string[] = [];
  for (let y = 0; y < SPRITE_SIZE; y += 1) {
    let line = '';
    for (let x = 0; x < SPRITE_SIZE; x += 1) line += glyph[sprite.pixels[y * SPRITE_SIZE + x] ?? 0];
    lines.push(line);
  }
  return lines.join('\n');
}

/** Largest whole-number scale of the 16px grid that fits in `size` points (at least 1). */
export function integerScale(size: number): number {
  return Math.max(1, Math.floor(size / SPRITE_SIZE));
}
