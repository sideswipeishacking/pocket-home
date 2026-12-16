/**
 * The one place that turns a product into its sprite. Results are memoised by
 * (seed, template, accent), so lists and grids never regenerate the same sprite.
 */
import { categoryFor } from '@/features/inventory/categories';

import { generateSprite, spriteRuns, type PixelRun, type Sprite } from './generate';
import { spriteSeedFor } from './hash';
import { isTemplateName, type TemplateName } from './templates';

export type SpriteSource = {
  name: string;
  brand?: string | null;
  category: string;
  sprite_seed?: number | null;
  sprite_template?: string | null;
};

export type ResolvedSprite = { sprite: Sprite; runs: PixelRun[]; key: string };

const cache = new Map<string, ResolvedSprite>();
const MAX_CACHE = 600;

export function spriteKey(source: SpriteSource): string {
  const seed = source.sprite_seed ?? spriteSeedFor(source.name, source.brand);
  const accent = categoryFor(source.category).accent;
  return `${seed}:${source.sprite_template ?? ''}:${accent}`;
}

/** Sprite for a product, or null when it can't be drawn (callers then show the category glyph). */
export function resolveSprite(source: SpriteSource): ResolvedSprite | null {
  const key = spriteKey(source);
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const category = categoryFor(source.category);
    const seed = source.sprite_seed ?? spriteSeedFor(source.name, source.brand);
    const template: TemplateName | undefined =
      source.sprite_template && isTemplateName(source.sprite_template)
        ? source.sprite_template
        : undefined;
    const sprite = generateSprite({
      seed,
      accent: category.accent,
      template,
      templates: category.templates,
    });
    const resolved = { sprite, runs: spriteRuns(sprite), key };
    if (cache.size >= MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, resolved);
    return resolved;
  } catch {
    return null;
  }
}

/** The stored fields for a new product: seed from its name and brand, template from its category. */
export function spriteFieldsFor(name: string, brand: string | null | undefined, category: string) {
  const seed = spriteSeedFor(name, brand);
  const sprite = generateSprite({
    seed,
    accent: categoryFor(category).accent,
    templates: categoryFor(category).templates,
  });
  return { sprite_seed: seed, sprite_template: sprite.template };
}
