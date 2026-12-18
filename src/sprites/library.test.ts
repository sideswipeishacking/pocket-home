import { categories } from '@/features/inventory/categories';

import { ART_PALETTE, LABEL_RAMPS, OUTLINE, type SpriteArt } from './art/palette';
import { buildSprite } from './generate';
import { categorySprites, isGenericSprite, spriteArt, spriteLibrary } from './library';
import { RULES } from './match';
import { SPRITE_SIZE } from './templates';

const LABEL_CHARS = new Set(['1', '2', '3']);
const library: readonly SpriteArt[] = spriteLibrary;

describe('sprite library', () => {
  it('has unique ids', () => {
    const ids = spriteLibrary.map((art) => art.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has a general picture for every category', () => {
    for (const category of categories) {
      const id = categorySprites[category.key as keyof typeof categorySprites];
      expect(id).toBeDefined();
      expect(spriteArt(id)).toBeDefined();
      expect(isGenericSprite(id)).toBe(true);
    }
  });

  it.each(library.map((art) => [art.id, art] as const))(
    '%s is 16x16, uses only its palette and keeps a clear margin',
    (_id, art) => {
      expect(art.rows).toHaveLength(SPRITE_SIZE);
      for (const row of art.rows) expect(row).toHaveLength(SPRITE_SIZE);

      // Every character is clear, outline, label or a colour of the shared or own palette.
      for (const char of art.rows.join('')) {
        if (char === '.' || char === 'o') continue;
        if (LABEL_CHARS.has(char)) continue;
        expect(art.colours?.[char] ?? ART_PALETTE[char]).toMatch(/^#[0-9A-F]{6}$/i);
      }
      for (const label of art.labels ?? []) expect(LABEL_RAMPS[label]).toBeDefined();

      // The outermost ring stays clear in the drawing and after the outline is added, so the
      // silhouette never touches the tile edge.
      const sprite = buildSprite(art, 0);
      expect(sprite.pixels).toHaveLength(SPRITE_SIZE * SPRITE_SIZE);
      for (let i = 0; i < SPRITE_SIZE; i += 1) {
        const edges = [
          [i, 0],
          [i, SPRITE_SIZE - 1],
          [0, i],
          [SPRITE_SIZE - 1, i],
        ];
        for (const [x, y] of edges) {
          expect(sprite.pixels[y! * SPRITE_SIZE + x!]).toBe(0);
        }
      }

      // The built palette is exactly the colours the drawing asks for, nothing else.
      expect(sprite.palette[0]).toBe('transparent');
      expect(sprite.palette[1]).toBe(OUTLINE);
      const used = new Set(sprite.pixels);
      sprite.palette.forEach((colour, index) => {
        if (index > 1) expect(used.has(index)).toBe(true);
        if (index > 0) expect(colour).toMatch(/^#[0-9A-F]{6}$/i);
      });
      expect(Math.max(...sprite.pixels)).toBeLessThan(sprite.palette.length);
    },
  );

  it('keeps every item visually distinct', () => {
    const shapes = new Map<string, string>();
    for (const art of spriteLibrary) {
      const shape = art.rows.join('\n');
      expect(shapes.get(shape)).toBeUndefined();
      shapes.set(shape, art.id);
    }
  });

  it('has keywords for every specific item', () => {
    const targeted = new Set(RULES.map((rule) => rule.sprite));
    const missing = spriteLibrary
      .filter((art) => !isGenericSprite(art.id) && !targeted.has(art.id))
      .map((art) => art.id);
    // Items only reached through another rule's swap (frozen chips) are listed here.
    expect(missing.filter((id) => id !== 'fries')).toEqual([]);
  });
});
