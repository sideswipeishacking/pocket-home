/**
 * Open Food Facts: a free, open product database (openfoodfacts.org, data under the Open Database
 * Licence). Only the barcode number is sent. Its entries are written by volunteers, so whatever it
 * returns is shown for the user to confirm before it is saved, and the source is recorded.
 */
import { Platform } from 'react-native';

import type { NetUnit, Nutrition } from '@/db/schema';

import { parsePackSize } from './units';

const API = 'https://world.openfoodfacts.org/api/v2/product';
const FIELDS = [
  'code',
  'product_name',
  'product_name_de',
  'product_name_en',
  'generic_name',
  'generic_name_de',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'serving_quantity',
  'nutriments',
  'ingredients_text',
  'ingredients_text_de',
  'ingredients_text_en',
  'allergens_tags',
  'traces_tags',
  'nutriscore_grade',
  'categories_tags',
  'image_front_url',
  'image_front_small_url',
].join(',');

export type ProductInfo = {
  barcode: string;
  /** What it is, without brand or size ("Vollmilch"). */
  shortName: string;
  /** As on the pack, with brand and variant. */
  fullName: string;
  brand: string | null;
  packSize: string | null;
  netQuantity: number | null;
  netUnit: NetUnit | null;
  servingSize: number | null;
  category:
    'food' | 'drinks' | 'dairy' | 'produce' | 'frozen' | 'cleaning' | 'household' | 'personal';
  nutrition: Nutrition | null;
  ingredients: string | null;
  allergens: string[];
  nutriScore: string | null;
  imageUrl: string | null;
  source: 'off';
};

type OffProduct = Record<string, unknown> & { nutriments?: Record<string, unknown> };

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : null;

const numOrNull = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};

/** "en:milk" → "milk", "de:sellerie" → "sellerie" */
const tagName = (tag: string) => tag.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ');

const ALLERGEN_LABELS: Record<string, string> = {
  gluten: 'Gluten',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  peanuts: 'Peanuts',
  soybeans: 'Soy',
  milk: 'Milk',
  nuts: 'Nuts',
  celery: 'Celery',
  mustard: 'Mustard',
  'sesame seeds': 'Sesame',
  'sulphur dioxide and sulphites': 'Sulphites',
  lupin: 'Lupin',
  molluscs: 'Molluscs',
};

function categoryFrom(tags: string[]): ProductInfo['category'] {
  const has = (...needles: string[]) => tags.some((t) => needles.some((n) => t.includes(n)));
  if (has('frozen')) return 'frozen';
  if (has('dairies', 'dairy', 'milks', 'cheeses', 'yogurts', 'butters')) return 'dairy';
  if (has('beverages', 'drinks', 'waters', 'juices', 'sodas')) return 'drinks';
  if (has('fruits', 'vegetables', 'fresh-produce')) return 'produce';
  if (has('cleaning', 'detergents', 'dishwashing')) return 'cleaning';
  if (has('hygiene', 'cosmetics', 'toothpastes', 'shampoos')) return 'personal';
  return 'food';
}

/** Short name: the generic name if given, else the product name without brand and size. */
export function shortNameFrom(name: string, brand: string | null, generic: string | null): string {
  if (generic && generic.length <= 40) return generic;
  let out = name;
  for (const b of (brand ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    out = out.replace(new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'ig'), '');
  }
  out = out
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|cl|stk|stück)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,–-]+|[\s,–-]+$/g, '')
    .trim();
  return out || name;
}

/** Map an Open Food Facts product to what the app stores. Pure, so it is unit-tested. */
export function mapOffProduct(barcode: string, p: OffProduct): ProductInfo | null {
  const name = str(p.product_name_de) ?? str(p.product_name) ?? str(p.product_name_en);
  if (!name) return null;
  const brand = str(p.brands)?.split(',')[0]?.trim() ?? null;
  const generic = str(p.generic_name_de) ?? str(p.generic_name);
  // The estimated-sign ℮ is often typed as a lone "e" ("400 g e").
  const packSize =
    str(p.quantity)
      ?.replace(/\s*(?:℮|\be\b)\s*/g, ' ')
      .trim() || null;
  const parsed = parsePackSize(packSize);
  let netQuantity = parsed?.quantity ?? null;
  let netUnit: NetUnit | null = parsed?.unit ?? null;
  if (netQuantity === null) {
    const q = numOrNull(p.product_quantity);
    const u = str(p.product_quantity_unit)?.toLowerCase();
    if (q && (u === 'g' || u === 'ml')) {
      netQuantity = q;
      netUnit = u;
    }
  }
  const n = p.nutriments ?? {};
  const nutrition: Nutrition = {};
  const put = (key: keyof Nutrition, offKey: string) => {
    const v = numOrNull(n[offKey]);
    if (v !== null) nutrition[key] = v;
  };
  put('energy_kcal', 'energy-kcal_100g');
  put('energy_kj', 'energy-kj_100g');
  put('fat', 'fat_100g');
  put('saturated_fat', 'saturated-fat_100g');
  put('carbs', 'carbohydrates_100g');
  put('sugars', 'sugars_100g');
  put('fiber', 'fiber_100g');
  put('protein', 'proteins_100g');
  put('salt', 'salt_100g');
  const allergens = [
    ...new Set(
      (Array.isArray(p.allergens_tags) ? (p.allergens_tags as string[]) : []).map((t) => {
        const key = tagName(t);
        return ALLERGEN_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
      }),
    ),
  ];
  const grade = str(p.nutriscore_grade)?.toLowerCase() ?? null;
  const categories = Array.isArray(p.categories_tags) ? (p.categories_tags as string[]) : [];
  const fullName = [brand && !name.toLowerCase().includes(brand.toLowerCase()) ? brand : null, name]
    .filter(Boolean)
    .join(' ');
  return {
    barcode,
    shortName: shortNameFrom(name, brand, generic),
    fullName: packSize && !fullName.includes(packSize) ? `${fullName} ${packSize}` : fullName,
    brand,
    packSize,
    netQuantity,
    netUnit,
    servingSize: numOrNull(p.serving_quantity),
    category: categoryFrom(categories),
    nutrition: Object.keys(nutrition).length > 0 ? nutrition : null,
    ingredients:
      str(p.ingredients_text_de) ?? str(p.ingredients_text) ?? str(p.ingredients_text_en),
    allergens,
    nutriScore: grade && /^[a-e]$/.test(grade) ? grade : null,
    imageUrl: str(p.image_front_url) ?? str(p.image_front_small_url),
    source: 'off',
  };
}

export type LookupResult =
  | { status: 'found'; product: ProductInfo }
  | { status: 'not_found' }
  | { status: 'offline' | 'error'; message: string };

/** Valid EAN-13 / EAN-8 / UPC-A check digit (scanners occasionally misread a digit). */
export function validGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export async function lookupBarcode(barcode: string, timeoutMs = 8000): Promise<LookupResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API}/${encodeURIComponent(barcode)}?fields=${FIELDS}`, {
      signal: controller.signal,
      headers:
        Platform.OS === 'web'
          ? { Accept: 'application/json' }
          : { Accept: 'application/json', 'User-Agent': 'PocketHome/0.2 (household app)' },
    });
    if (response.status === 404) return { status: 'not_found' };
    if (!response.ok)
      return { status: 'error', message: `Open Food Facts answered ${response.status}` };
    const body = (await response.json()) as { status?: number; product?: OffProduct };
    if (body.status !== 1 || !body.product) return { status: 'not_found' };
    const product = mapOffProduct(barcode, body.product);
    return product ? { status: 'found', product } : { status: 'not_found' };
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      status: 'offline',
      message: aborted
        ? 'Open Food Facts took too long to answer.'
        : 'No connection to Open Food Facts.',
    };
  } finally {
    clearTimeout(timer);
  }
}
