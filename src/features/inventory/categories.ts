import type { TemplateName } from '@/sprites/templates';

/**
 * Product categories. Mirrors public.categories in
 * supabase/migrations/20261215130000_household_schema.sql (a unit test keeps them equal).
 * `fallbackTile` names the room tile used as the category glyph when a sprite can't be drawn.
 */
export const categories = [
  {
    key: 'food',
    label: 'Food',
    accent: '#6FE3C4',
    templates: ['box', 'bag', 'jar', 'can'],
    fallbackTile: 'pantry',
  },
  {
    key: 'drinks',
    label: 'Drinks',
    accent: '#57C8F2',
    templates: ['bottle', 'carton', 'can'],
    fallbackTile: 'fridge',
  },
  {
    key: 'dairy',
    label: 'Dairy',
    accent: '#FFF3E2',
    templates: ['carton', 'jar', 'bottle'],
    fallbackTile: 'fridge',
  },
  {
    key: 'produce',
    label: 'Fruit and veg',
    accent: '#FFB27A',
    templates: ['punnet', 'bag'],
    fallbackTile: 'kitchen',
  },
  {
    key: 'frozen',
    label: 'Frozen',
    accent: '#8FD3FF',
    templates: ['bag', 'box'],
    fallbackTile: 'freezer',
  },
  {
    key: 'cleaning',
    label: 'Cleaning',
    accent: '#57C8F2',
    templates: ['bottle', 'tube', 'box'],
    fallbackTile: 'cleaning',
  },
  {
    key: 'household',
    label: 'Household',
    accent: '#B79CFF',
    templates: ['roll', 'box', 'bag'],
    fallbackTile: 'storage',
  },
  {
    key: 'personal',
    label: 'Personal care',
    accent: '#B79CFF',
    templates: ['tube', 'bar', 'bottle'],
    fallbackTile: 'bathroom',
  },
] as const satisfies readonly {
  key: string;
  label: string;
  accent: string;
  templates: readonly TemplateName[];
  fallbackTile: string;
}[];

export type CategoryKey = (typeof categories)[number]['key'];
export type Category = (typeof categories)[number];

export function categoryFor(key: string | null | undefined): Category {
  return categories.find((c) => c.key === key) ?? categories[0];
}

export function isCategoryKey(value: string): value is CategoryKey {
  return categories.some((c) => c.key === value);
}
