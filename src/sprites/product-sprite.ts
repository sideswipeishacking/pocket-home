/**
 * The one place that turns a product into its sprite: the library picture matched from its
 * name (match.ts), else the category's general picture. Results are memoised by every input the
 * match reads, so lists and grids never match or build the same sprite twice.
 */
import type { LabelName } from './art/palette';
import {
  buildSprite,
  labelFor,
  runsToPaths,
  spriteRuns,
  type ColourPath,
  type PixelRun,
  type Sprite,
} from './generate';
import { fnv1a32, spriteSeedFor } from './hash';
import { categorySprites, isGenericSprite, spriteArt, type SpriteId } from './library';
import { matchProduct } from './match';

export type SpriteSource = {
  name: string;
  brand?: string | null;
  /** Full name as printed on the pack (products.full_name); searched after the name. */
  full_name?: string | null;
  category: string;
  sprite_seed?: number | null;
  /** Stored picture id. Older rows hold legacy shape names, which are ignored. */
  sprite_template?: string | null;
};

export type ResolvedSprite = {
  sprite: Sprite;
  runs: PixelRun[];
  /** One SVG path per colour, for renderers that draw paths. */
  paths: ColourPath[];
  /** Changes whenever the picture changes; safe as a file name part after sanitising. */
  key: string;
};

const cache = new Map<string, ResolvedSprite>();
const MAX_CACHE = 600;

/** Bump when existing pictures are redrawn, so cached PNG files are written again. */
const ART_VERSION = 2;

/** The memo key: every field the matcher and builder read. */
export function spriteKey(source: SpriteSource): string {
  return [
    source.name,
    source.brand ?? '',
    source.full_name ?? '',
    source.category,
    source.sprite_seed ?? '',
    source.sprite_template ?? '',
  ].join('\u0000');
}

/** Which picture and label colour a product gets. */
export function spriteChoiceFor(source: SpriteSource): { id: SpriteId; label?: LabelName } {
  const match = matchProduct(source);
  if (match) return { id: match.sprite, label: match.label };
  // A picture chosen earlier (stored id of a specific item) is kept when the name no longer
  // says what it is; legacy shape names and general pictures are not.
  const stored = source.sprite_template;
  if (stored && spriteArt(stored) && !isGenericSprite(stored)) return { id: stored as SpriteId };
  const fallback =
    categorySprites[source.category as keyof typeof categorySprites] ?? categorySprites.food;
  return { id: fallback };
}

/** Sprite for a product, or null when it can't be drawn (callers then show the category glyph). */
export function resolveSprite(source: SpriteSource): ResolvedSprite | null {
  const memoKey = spriteKey(source);
  const hit = cache.get(memoKey);
  if (hit) return hit;
  try {
    const seed = source.sprite_seed ?? spriteSeedFor(source.name, source.brand);
    const choice = spriteChoiceFor(source);
    const art = spriteArt(choice.id);
    if (!art) return null;
    const label = labelFor(art, seed, choice.label);
    const sprite = buildSprite(art, seed, label);
    const runs = spriteRuns(sprite);
    const key = `v${ART_VERSION}-${art.id}-${label ?? 'plain'}-${fnv1a32(memoKey).toString(36)}`;
    const resolved = { sprite, runs, paths: runsToPaths(runs), key };
    if (cache.size >= MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(memoKey, resolved);
    return resolved;
  } catch {
    return null;
  }
}

/** The stored fields for a new product: seed from its name and brand, picture id from the match. */
export function spriteFieldsFor(
  name: string,
  brand: string | null | undefined,
  category: string,
  fullName?: string | null,
) {
  const seed = spriteSeedFor(name, brand);
  const { id } = spriteChoiceFor({ name, brand, full_name: fullName, category });
  return { sprite_seed: seed, sprite_template: id as string };
}
