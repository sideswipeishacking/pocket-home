/**
 * The extra product details (full name, nutrition, ingredients, allergens, photos) as editable
 * text, and back to product columns. Shared by Add item and the item's Edit details.
 */
import type { NetUnit, Nutrition, Product } from '@/db/schema';

import type { NutrientKey } from './nutrition';
import type { ProductInfo } from './off';
import { parsePackSize } from './units';

export const EU_ALLERGEN_LABELS = [
  'Gluten',
  'Crustaceans',
  'Eggs',
  'Fish',
  'Peanuts',
  'Soy',
  'Milk',
  'Nuts',
  'Celery',
  'Mustard',
  'Sesame',
  'Sulphites',
  'Lupin',
  'Molluscs',
] as const;

export const NUTRITION_FIELDS: readonly { key: NutrientKey; label: string; unit: string }[] = [
  { key: 'energy_kcal', label: 'Energy', unit: 'kcal' },
  { key: 'energy_kj', label: 'Energy', unit: 'kJ' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'saturated_fat', label: 'of which saturates', unit: 'g' },
  { key: 'carbs', label: 'Carbohydrate', unit: 'g' },
  { key: 'sugars', label: 'of which sugars', unit: 'g' },
  { key: 'fiber', label: 'Fibre', unit: 'g' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];

export type InfoSource = 'off' | 'photo' | 'manual' | 'demo';

export type ProductExtra = {
  fullName: string;
  servingSize: string;
  nutrition: Partial<Record<NutrientKey, string>>;
  ingredients: string;
  allergens: string[];
  nutriScore: string | null;
  source: InfoSource | null;
  /** Front of pack: a local file (photo taken here) or an Open Food Facts image URL. */
  frontImage: string | null;
  backImage: string | null;
};

export const emptyExtra: ProductExtra = {
  fullName: '',
  servingSize: '',
  nutrition: {},
  ingredients: '',
  allergens: [],
  nutriScore: null,
  source: null,
  frontImage: null,
  backImage: null,
};

const numText = (n: number | null | undefined) =>
  n === null || n === undefined ? '' : String(Math.round(n * 100) / 100);

function nutritionText(n: Nutrition | null | undefined): ProductExtra['nutrition'] {
  const out: ProductExtra['nutrition'] = {};
  for (const f of NUTRITION_FIELDS) {
    const v = n?.[f.key];
    if (typeof v === 'number') out[f.key] = numText(v);
  }
  return out;
}

export function extraFromOff(info: ProductInfo): ProductExtra {
  return {
    fullName: info.fullName,
    servingSize: numText(info.servingSize),
    nutrition: nutritionText(info.nutrition),
    ingredients: info.ingredients ?? '',
    allergens: info.allergens.filter((a) => (EU_ALLERGEN_LABELS as readonly string[]).includes(a)),
    nutriScore: info.nutriScore,
    source: 'off',
    frontImage: info.imageUrl,
    backImage: null,
  };
}

export function extraFromProduct(p: Product): ProductExtra {
  return {
    fullName: p.full_name ?? '',
    servingSize: numText(p.serving_size),
    nutrition: nutritionText(p.nutrition),
    ingredients: p.ingredients ?? '',
    allergens: p.allergens ?? [],
    nutriScore: p.nutri_score ?? null,
    source: (p.info_source as InfoSource | null) ?? null,
    frontImage: p.front_image_path,
    backImage: p.back_image_path,
  };
}

/** Fill only what is still empty in `into` (what the user typed wins). */
export function mergeExtra(into: ProductExtra, from: ProductExtra): ProductExtra {
  const nutrition = { ...from.nutrition, ...pickFilled(into.nutrition) };
  return {
    fullName: into.fullName || from.fullName,
    servingSize: into.servingSize || from.servingSize,
    nutrition,
    ingredients: into.ingredients || from.ingredients,
    allergens: into.allergens.length > 0 ? into.allergens : from.allergens,
    nutriScore: into.nutriScore ?? from.nutriScore,
    source: into.source ?? from.source,
    frontImage: into.frontImage ?? from.frontImage,
    backImage: into.backImage ?? from.backImage,
  };
}

function pickFilled<T extends Record<string, string | undefined>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v && v.trim())) as Partial<T>;
}

const parseNum = (text: string | undefined): number | null => {
  if (!text?.trim()) return null;
  const n = Number(text.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Product columns from the edited text. Bad numbers are dropped rather than guessed. */
export function productValues(
  extra: ProductExtra,
  packSize: string | null,
): Pick<
  Product,
  | 'full_name'
  | 'serving_size'
  | 'nutrition'
  | 'ingredients'
  | 'allergens'
  | 'nutri_score'
  | 'info_source'
  | 'net_quantity'
  | 'net_unit'
> {
  const nutrition: Nutrition = {};
  for (const f of NUTRITION_FIELDS) {
    const v = parseNum(extra.nutrition[f.key]);
    if (v !== null) nutrition[f.key] = v;
  }
  const pack = parsePackSize(packSize);
  return {
    full_name: extra.fullName.trim() || null,
    serving_size: parseNum(extra.servingSize),
    nutrition: Object.keys(nutrition).length > 0 ? nutrition : null,
    ingredients: extra.ingredients.trim() || null,
    allergens: extra.allergens,
    nutri_score: extra.nutriScore,
    info_source: extra.source,
    net_quantity: pack?.quantity ?? null,
    net_unit: (pack?.unit as NetUnit | undefined) ?? null,
  };
}

/** Plain warnings for the confirm step; never blocks saving. */
export function nutritionWarnings(extra: ProductExtra): string[] {
  const n = (k: NutrientKey) => parseNum(extra.nutrition[k]);
  const out: string[] = [];
  const fat = n('fat');
  const sat = n('saturated_fat');
  const carbs = n('carbs');
  const sugars = n('sugars');
  if (fat !== null && sat !== null && sat > fat + 0.05) out.push('Saturates are more than fat.');
  if (carbs !== null && sugars !== null && sugars > carbs + 0.05)
    out.push('Sugars are more than carbohydrate.');
  const total =
    (fat ?? 0) + (carbs ?? 0) + (n('protein') ?? 0) + (n('fiber') ?? 0) + (n('salt') ?? 0);
  if (total > 101)
    out.push('Fat, carbohydrate, protein, fibre and salt add up to more than 100 g.');
  const kcal = n('energy_kcal');
  const kj = n('energy_kj');
  if (kcal !== null && kj !== null && Math.abs(kj / 4.184 - kcal) > Math.max(8, kcal * 0.06))
    out.push('kJ and kcal don’t match (1 kcal = 4.184 kJ).');
  return out;
}
