/**
 * The backup reader: asks the downloaded vision model for the fields the text rules couldn't read,
 * as strict JSON. Only `missing` fields are requested and filled; every answer is type- and
 * range-checked, impossible or inconsistent values are dropped, and what is kept is marked as
 * model-filled with a lower confidence than text read by the rules. Runs fully on the phone.
 */
import { Platform } from 'react-native';

import { checkNutrition, NUTRIENT_NAMES } from '../nutrition';
import { fold, similarity } from '../text';
import {
  EU_ALLERGENS,
  NUTRIENT_KEYS,
  type Allergen,
  type DraftField,
  type NutrientKey,
  type ProductLabelDraft,
} from '../types';
import { holdContext, llamaRuntime, releaseLocalModel, type LlamaContextLike } from './runtime';
import { isLocalModelSupported, readyModelFiles } from './state';

/** Confidence for model answers: below anything the rules report as read. */
export const MODEL_CONFIDENCE = { seenInText: 0.45, notSeen: 0.3 } as const;

const TIMEOUT_MS = 180_000;

type JsonSchema = Record<string, unknown>;

const NUMBER = { type: ['number', 'null'] };
const STRING = { type: ['string', 'null'] };

const FIELD_HELP: Partial<Record<DraftField, string>> = {
  shortName: 'short_name: what the product is, without the brand (e.g. "Vollmilch", "Spaghetti")',
  fullName: 'full_name: brand, product name and variant as printed on the front',
  brand: 'brand: the brand name',
  netQuantity:
    'net_quantity and net_unit: the net content of one pack in g, ml or pcs (1 l = 1000 ml, 1 kg = 1000 g)',
  servingSize:
    'serving_size and serving_unit: the portion size printed next to the nutrition table',
  ingredients: 'ingredients: the ingredients list exactly as printed, without the word "Zutaten"',
  allergens: `allergens: allergens the ingredients contain, only from this list: ${EU_ALLERGENS.join(', ')}`,
};

/** JSON keys and schema for the requested fields. */
export function schemaFor(fields: DraftField[]): { schema: JsonSchema; help: string[] } {
  const properties: Record<string, unknown> = {};
  const help: string[] = [];
  for (const field of fields) {
    if (field.startsWith('nutrition.')) {
      const key = field.slice('nutrition.'.length) as NutrientKey;
      properties[key] = NUMBER;
      help.push(`${key}: ${NUTRIENT_NAMES[key]} per 100 g or 100 ml`);
      continue;
    }
    switch (field) {
      case 'shortName':
        properties.short_name = STRING;
        break;
      case 'fullName':
        properties.full_name = STRING;
        break;
      case 'brand':
        properties.brand = STRING;
        break;
      case 'ingredients':
        properties.ingredients = STRING;
        break;
      case 'netQuantity':
        properties.net_quantity = NUMBER;
        properties.net_unit = { type: ['string', 'null'], enum: ['g', 'ml', 'pcs', null] };
        break;
      case 'servingSize':
        properties.serving_size = NUMBER;
        properties.serving_unit = { type: ['string', 'null'], enum: ['g', 'ml', null] };
        break;
      case 'allergens':
        properties.allergens = {
          type: ['array', 'null'],
          items: { type: 'string', enum: [...EU_ALLERGENS] },
        };
        break;
    }
    const line = FIELD_HELP[field];
    if (line) help.push(line);
  }
  return {
    schema: {
      type: 'object',
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
    help,
  };
}

export function buildPrompt(draft: ProductLabelDraft, fields: DraftField[]): string {
  const { help } = schemaFor(fields);
  const known = [
    draft.brand && `brand: ${draft.brand}`,
    draft.shortName && `product: ${draft.shortName}`,
  ].filter(Boolean);
  return [
    'These photos show the front and back of one product package.',
    'Fill in only the fields below, using only text that is clearly printed on the package.',
    'If a value is not clearly printed, or you are not sure, answer null. Never estimate, calculate or guess.',
    'Nutrition values are per 100 g or 100 ml from the nutrition table, not per portion. Use a dot as decimal separator.',
    known.length ? `Already read from the package: ${known.join('; ')}.` : '',
    'Fields:',
    ...help.map((h) => `- ${h}`),
    'Answer with one JSON object and nothing else.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Parse the model's answer; anything that isn't a plain JSON object gives null. */
export function parseModelJson(text: string): Record<string, unknown> | null {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const value: unknown = JSON.parse(trimmed.slice(start, end + 1));
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const PLACEHOLDER =
  /^(null|none|unknown|n\/?a|nicht (lesbar|angegeben|sichtbar)|not (visible|printed|available)|-+|\?+)$/i;

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const t = value.replace(/\s+/g, ' ').trim();
  if (!t || t.length > max || PLACEHOLDER.test(t)) return null;
  return t;
}

function cleanNumber(value: unknown, min: number, max: number): number | null {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

const LIMIT: Record<NutrientKey, number> = {
  energy_kcal: 900,
  energy_kj: 3800,
  fat: 100,
  saturated_fat: 100,
  carbs: 100,
  sugars: 100,
  fiber: 100,
  protein: 100,
  salt: 100,
};

function numberInText(n: number, text: string): boolean {
  const variants = new Set([
    String(n),
    String(n).replace('.', ','),
    n.toFixed(1),
    n.toFixed(1).replace('.', ','),
  ]);
  return [...variants].some((v) =>
    new RegExp(`(^|[^0-9.,])${v.replace('.', '\\.')}([^0-9]|$)`).test(text),
  );
}

function stringInText(value: string, text: string): boolean {
  const v = fold(value);
  const t = fold(text);
  if (t.includes(v)) return true;
  return t.split('\n').some((line) => similarity(line, value) > 0.8);
}

/**
 * Merge validated model answers into a copy of the draft. Only fields listed in `missing` are
 * touched; values are marked source 'model' with a lower confidence.
 */
export function mergeModelAnswer(
  draft: ProductLabelDraft,
  answer: Record<string, unknown>,
): ProductLabelDraft {
  const next: ProductLabelDraft = {
    ...draft,
    nutrition: { ...draft.nutrition },
    nutritionModifiers: { ...draft.nutritionModifiers },
    confidence: { ...draft.confidence },
    source: { ...draft.source },
    missing: [...draft.missing],
    warnings: [...draft.warnings],
    allergens: [...draft.allergens],
  };
  const text = `${draft.rawText.front}\n${draft.rawText.back}`;
  const filled: DraftField[] = [];
  const fill = (field: DraftField, seen: boolean) => {
    next.confidence[field] = seen ? MODEL_CONFIDENCE.seenInText : MODEL_CONFIDENCE.notSeen;
    next.source[field] = 'model';
    filled.push(field);
  };
  const wants = new Set(draft.missing);

  if (wants.has('shortName')) {
    const v = cleanString(answer.short_name, 60);
    if (v) {
      next.shortName = v;
      fill('shortName', stringInText(v, text));
    }
  }
  if (wants.has('fullName')) {
    const v = cleanString(answer.full_name, 160);
    if (v) {
      next.fullName = v;
      fill('fullName', stringInText(v, text));
    }
  }
  if (wants.has('brand')) {
    const v = cleanString(answer.brand, 60);
    if (v) {
      next.brand = v;
      fill('brand', stringInText(v, text));
    }
  }
  if (wants.has('ingredients')) {
    const v = cleanString(answer.ingredients, 3000);
    if (v && v.length >= 3) {
      next.ingredients = v.replace(/^(zutaten|ingredients)\s*:\s*/i, '');
      fill('ingredients', false);
    }
  }
  if (wants.has('netQuantity')) {
    const q = cleanNumber(answer.net_quantity, 0.001, 50000);
    const u = answer.net_unit;
    if (q != null && (u === 'g' || u === 'ml' || u === 'pcs')) {
      next.netQuantity = q;
      next.netUnit = u;
      fill('netQuantity', numberInText(q, text) || numberInText(q / 1000, text));
    }
  }
  if (wants.has('servingSize')) {
    const q = cleanNumber(answer.serving_size, 0.1, 2000);
    const u = answer.serving_unit;
    if (q != null && (u === 'g' || u === 'ml')) {
      next.servingSize = { amount: q, unit: u };
      fill('servingSize', numberInText(q, text));
    }
  }
  if (wants.has('allergens') && Array.isArray(answer.allergens)) {
    const list = answer.allergens.filter((a): a is Allergen =>
      (EU_ALLERGENS as readonly string[]).includes(a as string),
    );
    next.allergens = EU_ALLERGENS.filter((a) => list.includes(a) || next.allergens.includes(a));
    next.mayContain = next.mayContain.filter((a) => !next.allergens.includes(a));
    fill('allergens', false);
  }

  const modelNutrients: NutrientKey[] = [];
  for (const key of NUTRIENT_KEYS) {
    if (!wants.has(`nutrition.${key}`)) continue;
    const v = cleanNumber(answer[key], 0, LIMIT[key]);
    if (v == null) continue;
    next.nutrition[key] = key.startsWith('energy') ? Math.round(v) : v;
    modelNutrients.push(key);
    fill(`nutrition.${key}`, numberInText(v, text));
  }
  // A model value that contradicts a value read from the text loses.
  const drop = (key: NutrientKey) => {
    if (!modelNutrients.includes(key)) return false;
    delete next.nutrition[key];
    delete next.confidence[`nutrition.${key}`];
    delete next.source[`nutrition.${key}`];
    filled.splice(filled.indexOf(`nutrition.${key}`), 1);
    return true;
  };
  const n = next.nutrition;
  if (n.saturated_fat != null && n.fat != null && n.saturated_fat > n.fat) {
    if (!drop('saturated_fat')) drop('fat');
  }
  if (n.sugars != null && n.carbs != null && n.sugars > n.carbs) {
    if (!drop('sugars')) drop('carbs');
  }
  if (n.energy_kj != null && n.energy_kcal != null) {
    const expected = n.energy_kcal * 4.184;
    if (Math.abs(n.energy_kj - expected) > Math.max(12, expected * 0.06)) {
      if (!drop('energy_kj')) drop('energy_kcal');
    }
  }
  const nutritionConfidence: Partial<Record<NutrientKey, number>> = {};
  for (const key of NUTRIENT_KEYS) {
    const c = next.confidence[`nutrition.${key}`];
    if (c != null) nutritionConfidence[key] = c;
  }
  const check = {
    values: next.nutrition,
    confidence: nutritionConfidence,
    warnings: [] as string[],
  };
  checkNutrition(check);
  for (const key of NUTRIENT_KEYS) {
    if (check.confidence[key] != null) next.confidence[`nutrition.${key}`] = check.confidence[key];
  }
  next.warnings.push(...check.warnings.filter((w) => !next.warnings.includes(w)));

  next.missing = next.missing.filter((f) => !filled.includes(f));
  if (filled.length) {
    next.warnings.push(
      `Filled in by the on-device model, please check: ${filled.map(fieldLabel).join(', ')}.`,
    );
  }
  return next;
}

function fieldLabel(field: DraftField): string {
  if (field.startsWith('nutrition.')) return NUTRIENT_NAMES[field.slice(10) as NutrientKey];
  return (
    {
      shortName: 'name',
      fullName: 'full name',
      brand: 'brand',
      netQuantity: 'quantity',
      servingSize: 'portion size',
      ingredients: 'ingredients',
      allergens: 'allergens',
    } as Record<string, string>
  )[field]!;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new Error('The on-device model took too long.'));
    }, ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Ask the on-device model for the draft's missing fields. Returns the draft unchanged (with a
 * warning) when the model isn't supported or downloaded, nothing is missing, or the answer was
 * unusable. Never fills a field the rules already read.
 */
export async function fillGapsWithLocalModel(
  imageUris: string[],
  draft: ProductLabelDraft,
): Promise<ProductLabelDraft> {
  const fields = draft.missing;
  if (!fields.length || !imageUris.length) return draft;
  const runtime = llamaRuntime();
  const files = readyModelFiles();
  if (!isLocalModelSupported() || !runtime || !files) {
    return { ...draft, warnings: [...draft.warnings, 'The on-device model is not downloaded.'] };
  }

  let context: LlamaContextLike | null = null;
  try {
    context = await runtime.initLlama({
      model: files.model,
      n_ctx: files.spec.contextTokens,
      n_batch: 512,
      // Metal on iPhones; CPU on Android, where GPU support depends on the chip.
      n_gpu_layers: Platform.OS === 'ios' ? 99 : 0,
      ctx_shift: false,
      use_mlock: false,
    });
    holdContext(context);
    const ok = await context.initMultimodal({
      path: files.mmproj,
      use_gpu: Platform.OS === 'ios',
      image_max_tokens: files.spec.imageMaxTokens,
    });
    if (!ok) throw new Error('The model could not load its image reader.');

    const { schema } = schemaFor(fields);
    const ctx = context;
    const result = await withTimeout(
      ctx.completion({
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: buildPrompt(draft, fields) },
              ...imageUris.slice(0, 2).map((url) => ({ type: 'image_url', image_url: { url } })),
            ],
          },
        ],
        n_predict: 700,
        temperature: 0,
        response_format: { type: 'json_schema', json_schema: { strict: true, schema } },
      }),
      TIMEOUT_MS,
      () => void ctx.stopCompletion?.().catch(() => undefined),
    );
    const answer = parseModelJson(result.content || result.text || '');
    if (!answer) {
      return {
        ...draft,
        warnings: [...draft.warnings, 'The on-device model gave no usable answer.'],
      };
    }
    return mergeModelAnswer(draft, answer);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...draft, warnings: [...draft.warnings, `On-device model: ${message}`] };
  } finally {
    // The model needs 1 to 2 GB of memory: free it straight away.
    if (context) await releaseLocalModel();
  }
}
