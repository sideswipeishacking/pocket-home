/**
 * The product sprite library: hand-drawn 16x16 pictures of common groceries and household
 * goods, plus one general picture per category for anything the matcher (match.ts) can't place.
 */
import { dairyArt } from './art/dairy';
import { drinksArt } from './art/drinks';
import { freshArt } from './art/fresh';
import { homeArt } from './art/home';
import type { SpriteArt } from './art/palette';
import { pantryArt } from './art/pantry';
import { produceArt } from './art/produce';

export const spriteLibrary = [
  ...dairyArt,
  ...pantryArt,
  ...drinksArt,
  ...produceArt,
  ...freshArt,
  ...homeArt,
] as const;

export type SpriteId = (typeof spriteLibrary)[number]['id'];

const byId = new Map<string, SpriteArt>(spriteLibrary.map((art) => [art.id, art]));

export function spriteArt(id: string): SpriteArt | undefined {
  return byId.get(id);
}

export function isSpriteId(value: string): value is SpriteId {
  return byId.has(value);
}

/** The general picture per category key (see features/inventory/categories.ts). */
export const categorySprites = {
  food: 'food',
  drinks: 'drinks',
  dairy: 'dairy',
  produce: 'produce',
  frozen: 'frozen',
  cleaning: 'cleaning',
  household: 'household',
  personal: 'personal',
} as const satisfies Record<string, SpriteId>;

const generic = new Set<string>(Object.values(categorySprites));

/** True for the per-category general pictures, false for pictures of a specific item. */
export function isGenericSprite(id: string): boolean {
  return generic.has(id);
}
