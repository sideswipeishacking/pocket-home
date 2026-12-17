/**
 * Bridge from the add-item screen to the on-device label reader (src/features/recognition).
 * Everything runs on the phone: the OS text reader reads the photos, rules turn the text into
 * fields, and the optional downloaded model fills only what the rules couldn't read. No photo
 * leaves the phone for reading. The user always confirms the result once.
 */
import {
  fillGapsWithLocalModel,
  isBarcodeReaderAvailable,
  isLocalModelSupported,
  isTextReaderAvailable,
  localModelState,
  parseProductLabel,
  readBarcodes,
  readText,
  type Allergen,
  type ProductLabelDraft,
} from '@/features/recognition';

import { EU_ALLERGEN_LABELS, type ProductExtra } from './product-info';
import { formatQuantity, tidy } from './units';

export type LabelReadResult =
  | {
      ok: true;
      name: string | null;
      brand: string | null;
      packSize: string | null;
      category: 'food' | 'cleaning' | null;
      extra: Partial<ProductExtra>;
      /** Keys of fields that were filled ("fullName", "nutrition.fat", …). */
      filled: string[];
      warnings: string[];
      missing: string[];
      /** True when the on-device model filled at least one field. */
      usedModel: boolean;
      /** EAN/UPC printed on the pack (check digit verified), when the photos show one. */
      barcode: string | null;
    }
  | { ok: false; reason: 'unavailable' | 'nothing-read' | 'error'; message: string };

export function labelReaderAvailable(): boolean {
  return isTextReaderAvailable();
}

const ALLERGEN_LABEL: Record<Allergen, (typeof EU_ALLERGEN_LABELS)[number]> = {
  gluten: 'Gluten',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  peanuts: 'Peanuts',
  soy: 'Soy',
  milk: 'Milk',
  nuts: 'Nuts',
  celery: 'Celery',
  mustard: 'Mustard',
  sesame: 'Sesame',
  sulphites: 'Sulphites',
  lupin: 'Lupin',
  molluscs: 'Molluscs',
};

const FIELD_NAMES: Record<string, string> = {
  shortName: 'name',
  fullName: 'full name',
  brand: 'brand',
  netQuantity: 'pack size',
  servingSize: 'portion size',
  ingredients: 'ingredients',
  allergens: 'allergens',
  'nutrition.energy_kcal': 'energy',
  'nutrition.energy_kj': 'energy (kJ)',
  'nutrition.fat': 'fat',
  'nutrition.saturated_fat': 'saturated fat',
  'nutrition.carbs': 'carbohydrates',
  'nutrition.sugars': 'sugars',
  'nutrition.fiber': 'fibre',
  'nutrition.protein': 'protein',
  'nutrition.salt': 'salt',
};

const decimal = (n: number) => String(tidy(n));

/** The reader's draft in the add-item form's terms. Exported for tests. */
export function draftToResult(draft: ProductLabelDraft): Extract<LabelReadResult, { ok: true }> {
  const filled: string[] = [];
  const extra: Partial<ProductExtra> = {};
  if (draft.fullName) {
    extra.fullName = draft.fullName;
    filled.push('fullName');
  }
  if (draft.servingSize) {
    extra.servingSize = decimal(draft.servingSize.amount);
    filled.push('servingSize');
  }
  if (draft.ingredients) {
    extra.ingredients = draft.ingredients;
    filled.push('ingredients');
  }
  const nutrition: ProductExtra['nutrition'] = {};
  for (const [key, value] of Object.entries(draft.nutrition)) {
    if (typeof value !== 'number') continue;
    nutrition[key as keyof typeof nutrition] = decimal(value);
    filled.push(`nutrition.${key}`);
  }
  if (Object.keys(nutrition).length) extra.nutrition = nutrition;
  if (draft.allergens.length) {
    extra.allergens = draft.allergens.map((a) => ALLERGEN_LABEL[a]);
    filled.push('allergens');
  }
  if (draft.kind === 'food' || Object.keys(nutrition).length) extra.source = 'photo';

  let packSize: string | null = null;
  if (draft.netQuantity && draft.netUnit) {
    const each = formatQuantity(draft.netQuantity, draft.netUnit);
    packSize = draft.packCount && draft.packCount > 1 ? `${draft.packCount} x ${each}` : each;
  }
  if (draft.shortName) filled.push('name');
  if (draft.brand) filled.push('brand');
  if (packSize) filled.push('packSize');

  const warnings = [...draft.warnings];
  const mayContain = draft.mayContain.map((a) => ALLERGEN_LABEL[a]);
  if (mayContain.length) warnings.push(`May contain traces of: ${mayContain.join(', ')}.`);

  return {
    ok: true,
    name: draft.shortName,
    brand: draft.brand,
    packSize,
    category: draft.kind === 'food' ? 'food' : draft.kind === 'non-food' ? 'cleaning' : null,
    extra,
    filled,
    warnings,
    missing: draft.missing.map((f) => FIELD_NAMES[f] ?? f),
    usedModel: Object.values(draft.source).includes('model'),
    barcode: null,
  };
}

/** The first retail code (EAN/UPC with a valid check digit) on the back, else the front. */
async function packBarcode(uris: (string | null)[]): Promise<string | null> {
  if (!isBarcodeReaderAvailable()) return null;
  for (const uri of uris) {
    if (!uri) continue;
    const reads = await readBarcodes(uri).catch(() => []);
    const hit = reads.find((r) => r.checksumValid === true && /^\d{8,14}$/.test(r.data));
    if (hit) return hit.data;
  }
  return null;
}

export async function readLabel(
  frontUri: string | null,
  backUri: string | null,
  options: { knownBrands?: string[] } = {},
): Promise<LabelReadResult> {
  if (!isTextReaderAvailable()) {
    return {
      ok: false,
      reason: 'unavailable',
      message:
        'Reading photos needs the new app version (the reader runs on the phone itself). Type the details in for now.',
    };
  }
  try {
    const [front, back] = await Promise.all([
      frontUri ? readText(frontUri) : Promise.resolve(null),
      backUri ? readText(backUri) : Promise.resolve(null),
    ]);
    let draft = parseProductLabel(front, back, { knownBrands: options.knownBrands });
    if (!draft.rawText.front.trim() && !draft.rawText.back.trim()) {
      return {
        ok: false,
        reason: 'nothing-read',
        message:
          'No text was found. Take the photos again in good light, with the label flat and filling the frame.',
      };
    }
    // The optional model only fills gaps, and only once it has been downloaded.
    if (draft.missing.length && isLocalModelSupported() && localModelState().status === 'ready') {
      const uris = [frontUri, backUri].filter((u): u is string => !!u);
      draft = await fillGapsWithLocalModel(uris, draft);
    }
    return { ...draftToResult(draft), barcode: await packBarcode([backUri, frontUri]) };
  } catch (error) {
    return {
      ok: false,
      reason: 'error',
      message:
        error instanceof Error && error.message
          ? `The photos couldn't be read: ${error.message}`
          : "The photos couldn't be read. Type the details in instead.",
    };
  }
}
