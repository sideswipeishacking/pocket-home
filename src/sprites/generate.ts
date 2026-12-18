/**
 * Turns a hand-drawn library sprite (art/*.ts) into the pixel grid the renderers draw.
 *
 * - 16x16 logical grid. Renderers scale by whole numbers only (nearest neighbour).
 * - The navy outline is added around the silhouette here (4-neighbour, so corners stay soft),
 *   on top of any inner outline the artist drew with 'o'.
 * - The only per-product variation is the label colour ('1' '2' '3'), picked from the seed or
 *   from the keyword match (e.g. an orange can for Fanta), so the same item always looks alike.
 * - Pure and deterministic: no Math.random, results memoised per (sprite id, label).
 */
import { ART_PALETTE, LABEL_RAMPS, OUTLINE, type LabelName, type SpriteArt } from './art/palette';
import { mulberry32, nextInt } from './hash';
import { SPRITE_SIZE, type TemplateName } from './templates';

export type Sprite = {
  seed: number;
  /** Library sprite id (also stored in products.sprite_template). */
  template: string;
  /** Row-major palette indices, SPRITE_SIZE * SPRITE_SIZE entries. 0 is transparent. */
  pixels: readonly number[];
  /** Colour per palette index; index 0 is 'transparent', index 1 the outline. */
  palette: readonly string[];
};

const LABEL_SLOTS = { '1': 0, '2': 1, '3': 2 } as const;

/** The art's grid with the outer outline added, as characters. Cached per art object. */
const outlined = new WeakMap<SpriteArt, string[]>();

function outlineGrid(art: SpriteArt): string[] {
  const hit = outlined.get(art);
  if (hit) return hit;
  const size = SPRITE_SIZE;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= size || y >= size ? '.' : (art.rows[y]?.[x] ?? '.');
  const solid = (x: number, y: number) => {
    const char = at(x, y);
    return char !== '.' && char !== 'o';
  };
  const grid: string[] = [];
  for (let y = 0; y < size; y += 1) {
    let line = '';
    for (let x = 0; x < size; x += 1) {
      const char = at(x, y);
      const edge = solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1);
      line += char === '.' && edge ? 'o' : char;
    }
    grid.push(line);
  }
  outlined.set(art, grid);
  return grid;
}

/** Colour of one grid character for this art and label. */
function colourOf(art: SpriteArt, char: string, label: LabelName | undefined): string {
  if (char === 'o') return OUTLINE;
  if (char in LABEL_SLOTS) {
    const ramp = LABEL_RAMPS[label ?? art.labels?.[0] ?? 'blue'];
    return ramp[LABEL_SLOTS[char as keyof typeof LABEL_SLOTS]];
  }
  return art.colours?.[char] ?? ART_PALETTE[char] ?? OUTLINE;
}

/** The label colour a product gets: the matcher's choice, else one of the art's labels by seed. */
export function labelFor(
  art: SpriteArt,
  seed: number,
  preferred?: LabelName | null,
): LabelName | undefined {
  if (preferred) return preferred;
  if (!art.labels || art.labels.length === 0) return undefined;
  return art.labels[(seed >>> 0) % art.labels.length];
}

/** Builds the sprite for a library art and label. Pure; the seed is only carried along. */
export function buildSprite(art: SpriteArt, seed: number, label?: LabelName): Sprite {
  const grid = outlineGrid(art);
  const palette = ['transparent', OUTLINE];
  const indexOf = new Map<string, number>([['o', 1]]);
  const pixels: number[] = [];
  for (const line of grid) {
    for (const char of line) {
      if (char === '.') {
        pixels.push(0);
        continue;
      }
      let index = indexOf.get(char);
      if (index === undefined) {
        const colour = colourOf(art, char, label);
        const existing = palette.indexOf(colour);
        index = existing >= 0 ? existing : palette.push(colour) - 1;
        indexOf.set(char, index);
      }
      pixels.push(index);
    }
  }
  return { seed, template: art.id, pixels, palette };
}

/** The legacy shape a product gets when none is stored: chosen from its category by seed. */
export function templateForSeed(seed: number, choices: readonly TemplateName[]): TemplateName {
  const random = mulberry32(seed);
  const pool: readonly TemplateName[] = choices.length > 0 ? choices : ['box'];
  return pool[nextInt(random, 0, pool.length - 1)] as TemplateName;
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
      if (value !== 0) {
        runs.push({ x, y, width: end - x, colour: sprite.palette[value] ?? OUTLINE });
      }
      x = end;
    }
  }
  return runs;
}

export type ColourPath = { colour: string; d: string };

/**
 * One SVG path per colour (every run of that colour as a closed rectangle), so a renderer draws
 * a sprite with a handful of nodes instead of one rect per run.
 */
export function runsToPaths(runs: readonly PixelRun[]): ColourPath[] {
  const byColour = new Map<string, string>();
  for (const run of runs) {
    const segment = `M${run.x} ${run.y}h${run.width}v1h-${run.width}z`;
    byColour.set(run.colour, (byColour.get(run.colour) ?? '') + segment);
  }
  return [...byColour].map(([colour, d]) => ({ colour, d }));
}

/** ASCII rendering of the grid (palette index as a base-36 digit), for tests and debugging. */
export function spriteToAscii(sprite: Sprite): string {
  const lines: string[] = [];
  for (let y = 0; y < SPRITE_SIZE; y += 1) {
    let line = '';
    for (let x = 0; x < SPRITE_SIZE; x += 1) {
      const value = sprite.pixels[y * SPRITE_SIZE + x] ?? 0;
      line += value === 0 ? '.' : value === 1 ? 'o' : value.toString(36);
    }
    lines.push(line);
  }
  return lines.join('\n');
}

/** Largest whole-number scale of the 16px grid that fits in `size` points (at least 1). */
export function integerScale(size: number): number {
  return Math.max(1, Math.floor(size / SPRITE_SIZE));
}
