/**
 * Grid size of product sprites, and the legacy shape names.
 *
 * Products used to get a procedural sprite from one of these shapes. The names live on in
 * public.categories (each category lists its shapes) and in products.sprite_template of older
 * rows; the sprite library (library.ts) now picks the picture from the product's name instead,
 * and ignores these names.
 */

export const SPRITE_SIZE = 16;

export const templateNames = [
  'bottle',
  'carton',
  'box',
  'bag',
  'tube',
  'jar',
  'can',
  'roll',
  'bar',
  'punnet',
] as const;

export type TemplateName = (typeof templateNames)[number];

export function isTemplateName(value: string): value is TemplateName {
  return (templateNames as readonly string[]).includes(value);
}
