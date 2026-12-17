/**
 * Turns the text read from the front and back of a pack into a product draft for the user to
 * confirm once. Rules only: every value comes from printed text, nothing is estimated, and a
 * field that wasn't read is listed in `missing` (the on-device model may fill those later,
 * marked as such).
 */
import { allergenStatements, detectAllergens } from './allergens';
import { groupRows } from './geometry';
import { readIngredients } from './ingredients';
import { readNames } from './naming';
import { readNutrition } from './nutrition';
import { readNetQuantity } from './quantity';
import { fold } from './text';
import {
  EU_ALLERGENS,
  NUTRIENT_KEYS,
  type Allergen,
  type DraftField,
  type OcrResult,
  type ProductLabelDraft,
} from './types';

export type ParseLabelOptions = {
  /** Brands the household already has; a match on the pack is trusted more than a guess by size. */
  knownBrands?: string[];
};

const NON_FOOD =
  /reiniger|reinigung|spulmittel|waschmittel|weichspuler|entkalker|putzmittel|desinfektion|toilette|\bwc\b|geschirr|spultabs|shampoo|duschgel|zahnpasta|deodorant|cleaner|detergent|dishwash|washing|bleach|tenside|surfactant|\bh3\d\d\b|\beuh\d{3}\b|gefahrenhinweis|darf nicht in die hande von kindern|keep out of reach|nicht einnehmen|augenreizung/;
const FOOD = /mindestens haltbar|zu verbrauchen bis|best before|nahrwert|brennwert|\bzutat(en)?\b/;

export function ocrText(ocr: OcrResult | null): string {
  if (!ocr) return '';
  return groupRows(ocr)
    .map((r) => r.text)
    .join('\n');
}

export function emptyDraft(): ProductLabelDraft {
  return {
    shortName: null,
    fullName: null,
    brand: null,
    netQuantity: null,
    netUnit: null,
    packCount: null,
    servingSize: null,
    nutrition: {},
    nutritionBasis: null,
    nutritionModifiers: {},
    ingredients: null,
    allergens: [],
    mayContain: [],
    kind: 'unknown',
    confidence: {},
    source: {},
    missing: [],
    warnings: [],
    rawText: { front: '', back: '' },
  };
}

export function parseProductLabel(
  front: OcrResult | null,
  back: OcrResult | null,
  options: ParseLabelOptions = {},
): ProductLabelDraft {
  const draft = emptyDraft();
  draft.rawText = { front: ocrText(front), back: ocrText(back) };
  const allText = `${draft.rawText.front}\n${draft.rawText.back}`;
  const folded = fold(allText);
  const set = (field: DraftField, confidence: number) => {
    draft.confidence[field] = Math.round(Math.max(0, Math.min(1, confidence)) * 100) / 100;
    draft.source[field] = 'ocr';
  };

  // Nutrition (per 100 g/ml) and serving size.
  const nutrition = readNutrition(back, front);
  draft.nutrition = nutrition.values;
  draft.nutritionModifiers = nutrition.modifiers;
  draft.nutritionBasis = nutrition.basis;
  for (const key of NUTRIENT_KEYS) {
    const c = nutrition.confidence[key];
    if (draft.nutrition[key] != null && c != null) set(`nutrition.${key}`, c);
  }
  if (nutrition.servingSize) {
    draft.servingSize = nutrition.servingSize;
    set('servingSize', nutrition.servingConfidence);
  }
  draft.warnings.push(...nutrition.warnings);

  // Ingredients.
  const ingredients = readIngredients(back) ?? readIngredients(front);
  if (ingredients) {
    draft.ingredients = ingredients.text;
    set('ingredients', ingredients.confidence);
  }

  // What kind of product this is decides which fields apply.
  const nonFood = NON_FOOD.test(folded);
  const food = nutrition.found || FOOD.test(folded);
  draft.kind = food ? 'food' : nonFood ? 'non-food' : 'unknown';

  // Quantity.
  const quantity = readNetQuantity(front, back);
  if (quantity) {
    draft.netQuantity = quantity.amount;
    draft.netUnit = quantity.unit;
    draft.packCount = quantity.packCount;
    set('netQuantity', quantity.confidence);
  }

  // Names.
  const names = readNames(front, back, {
    knownBrands: options.knownBrands,
    quantityText: quantity?.text ?? null,
  });
  if (names.brand) {
    draft.brand = names.brand;
    set('brand', names.brandConfidence);
  }
  if (names.shortName) {
    draft.shortName = names.shortName;
    set('shortName', names.shortNameConfidence);
  }
  if (names.fullName) {
    draft.fullName = names.fullName;
    set('fullName', names.fullNameConfidence);
  }

  // Allergens: from the ingredients and from "Allergene:"/"Kann Spuren von" statements. A
  // single-ingredient food (milk) has no ingredients list; its name is the ingredient.
  if (draft.kind !== 'non-food') {
    const statements = allergenStatements(`${draft.rawText.back.replace(/\n/g, ' ')}`);
    const contains = new Set<Allergen>(statements.contains);
    let allergenConfidence = statements.contains.length ? 0.8 : 0;
    if (ingredients) {
      for (const a of detectAllergens(ingredients.text)) contains.add(a);
      allergenConfidence = Math.max(allergenConfidence, ingredients.confidence * 0.85);
    } else if (draft.shortName && draft.kind === 'food') {
      const fromName = detectAllergens(`${draft.shortName} ${draft.fullName ?? ''}`);
      fromName.forEach((a) => contains.add(a));
      if (fromName.length) {
        allergenConfidence = Math.max(allergenConfidence, 0.5);
        draft.warnings.push('No ingredients list was read; allergens come from the product name.');
      }
    }
    draft.allergens = EU_ALLERGENS.filter((a) => contains.has(a));
    draft.mayContain = statements.mayContain.filter((a) => !contains.has(a));
    if (allergenConfidence > 0) set('allergens', allergenConfidence);
  }

  draft.missing = missingFields(draft, /portion|serving/.test(fold(draft.rawText.back)));
  return draft;
}

/** Fields that apply to this kind of product but have no value. */
export function missingFields(draft: ProductLabelDraft, mentionsPortion = false): DraftField[] {
  const missing: DraftField[] = [];
  if (!draft.shortName) missing.push('shortName');
  if (!draft.fullName) missing.push('fullName');
  if (!draft.brand) missing.push('brand');
  if (draft.netQuantity == null) missing.push('netQuantity');
  if (draft.kind === 'non-food') return missing;
  if (!draft.ingredients) missing.push('ingredients');
  if (draft.confidence.allergens == null) missing.push('allergens');
  if (mentionsPortion && !draft.servingSize) missing.push('servingSize');
  for (const key of NUTRIENT_KEYS) {
    if (draft.nutrition[key] == null) missing.push(`nutrition.${key}`);
  }
  return missing;
}
