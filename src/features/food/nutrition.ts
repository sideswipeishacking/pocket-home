/**
 * Nutrition maths. Values are per 100 g / 100 ml as printed on the pack (EU nutrition declaration);
 * a logged amount fixes the nutrition of that amount. Missing values stay missing: totals say how
 * many entries had no data instead of counting them as zero.
 */
import type { Nutrition } from '@/db/schema';

export type NutrientKey = keyof Nutrition;

export const NUTRIENTS: readonly {
  key: NutrientKey;
  label: string;
  unit: 'kcal' | 'kJ' | 'g';
  /** Indented "of which" row in the EU table. */
  sub?: boolean;
}[] = [
  { key: 'energy_kcal', label: 'Energy', unit: 'kcal' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'saturated_fat', label: 'of which saturates', unit: 'g', sub: true },
  { key: 'carbs', label: 'Carbohydrate', unit: 'g' },
  { key: 'sugars', label: 'of which sugars', unit: 'g', sub: true },
  { key: 'fiber', label: 'Fibre', unit: 'g' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];

/** Short names for chips and compact rows. */
export const NUTRIENT_SHORT: Record<NutrientKey, string> = {
  energy_kcal: 'Calories',
  energy_kj: 'Kilojoules',
  fat: 'Fat',
  saturated_fat: 'Saturates',
  carbs: 'Carbs',
  sugars: 'Sugar',
  fiber: 'Fibre',
  protein: 'Protein',
  salt: 'Salt',
};

/**
 * EU Reference Intakes for an average adult (Regulation (EU) No 1169/2011, Annex XIII, Part B).
 * Offered as a starting point for targets, labelled as such; never applied without the user.
 */
export const EU_REFERENCE_INTAKES: Nutrition = {
  energy_kcal: 2000,
  fat: 70,
  saturated_fat: 20,
  carbs: 260,
  sugars: 90,
  protein: 50,
  salt: 6,
};

const KJ_PER_KCAL = 4.184;

const round = (n: number, step: number) => Math.round(n / step) * step;

/** kcal, or kJ converted when only kJ was printed. */
export function energyKcal(n: Nutrition | null | undefined): number | undefined {
  if (!n) return undefined;
  if (typeof n.energy_kcal === 'number') return n.energy_kcal;
  if (typeof n.energy_kj === 'number') return n.energy_kj / KJ_PER_KCAL;
  return undefined;
}

/** Nutrition of `grams` of a product whose values are per 100. null when either is unknown. */
export function scaleNutrition(
  per100: Nutrition | null | undefined,
  grams: number | null | undefined,
): Nutrition | null {
  if (!per100 || grams === null || grams === undefined || !(grams >= 0)) return null;
  const out: Nutrition = {};
  const kcal = energyKcal(per100);
  if (kcal !== undefined) out.energy_kcal = round((kcal * grams) / 100, 0.1);
  for (const key of [
    'fat',
    'saturated_fat',
    'carbs',
    'sugars',
    'fiber',
    'protein',
    'salt',
  ] as const) {
    const v = per100[key];
    if (typeof v === 'number') out[key] = round((v * grams) / 100, 0.01);
  }
  return Object.keys(out).length > 0 ? out : null;
}

export type NutritionTotal = Required<Pick<Nutrition, 'energy_kcal'>> &
  Omit<Nutrition, 'energy_kj'> & {
    /** Entries counted. */
    entries: number;
    /** Entries without any nutrition data (not included in the sums). */
    unknown: number;
  };

export function sumNutrition(list: readonly (Nutrition | null | undefined)[]): NutritionTotal {
  const total: NutritionTotal = { energy_kcal: 0, entries: list.length, unknown: 0 };
  for (const n of list) {
    if (!n || Object.keys(n).length === 0) {
      total.unknown += 1;
      continue;
    }
    const kcal = energyKcal(n);
    if (kcal !== undefined) total.energy_kcal += kcal;
    for (const key of [
      'fat',
      'saturated_fat',
      'carbs',
      'sugars',
      'fiber',
      'protein',
      'salt',
    ] as const) {
      const v = n[key];
      if (typeof v === 'number') total[key] = (total[key] ?? 0) + v;
    }
  }
  total.energy_kcal = round(total.energy_kcal, 0.1);
  for (const key of [
    'fat',
    'saturated_fat',
    'carbs',
    'sugars',
    'fiber',
    'protein',
    'salt',
  ] as const)
    if (typeof total[key] === 'number') total[key] = round(total[key]!, 0.01);
  return total;
}

/** The nutrients that can split the calories; the others carry none worth showing. */
export const SPLIT_NUTRIENTS: readonly NutrientKey[] = [
  'protein',
  'carbs',
  'sugars',
  'fat',
  'saturated_fat',
];

/** One block of the calorie split. Sugar wears the carbs colour, saturates the fat colour. */
export interface EnergyPart {
  key: 'protein' | 'carbs' | 'sugars' | 'fat' | 'saturated_fat' | 'rest';
  family: 'protein' | 'carbs' | 'fat' | 'rest';
  /** An "of which" part of carbs or fat (drawn striped). */
  part: boolean;
  label: string;
  /** Grams in this block; none for the rest. */
  grams?: number;
  kcal: number;
  /** Whole percent; the blocks add up to 100. */
  pct: number;
}

/**
 * Where the calories come from, split by the nutrients someone chose to see. Energy is counted
 * from protein, carbohydrate and fat at 4, 4 and 9 kcal per gram (EU 1169/2011, Annex XIV);
 * fibre and salt are left out. Sugar is part of the carbs and saturates part of the fat, so
 * when both are chosen the parent shows what is left ("Other carbs"). Energy from nutrients
 * not chosen goes into "Rest". Null when none of the chosen nutrients carries calories, an
 * empty list when they do but nothing was recorded.
 */
export function energySplit(
  n: Pick<Nutrition, 'protein' | 'carbs' | 'sugars' | 'fat' | 'saturated_fat'>,
  chosen: readonly NutrientKey[],
): EnergyPart[] | null {
  const has = (key: NutrientKey) => chosen.includes(key);
  if (!SPLIT_NUTRIENTS.some(has)) return null;
  const protein = n.protein ?? 0;
  const sugars = n.sugars ?? 0;
  const carbs = Math.max(n.carbs ?? 0, sugars);
  const saturated = n.saturated_fat ?? 0;
  const fat = Math.max(n.fat ?? 0, saturated);
  const total = protein * 4 + carbs * 4 + fat * 9;
  if (total <= 0) return [];

  const parts: Omit<EnergyPart, 'pct'>[] = [];
  const add = (part: Omit<EnergyPart, 'kcal' | 'pct'>, kcalPerGram: number) => {
    const kcal = (part.grams ?? 0) * kcalPerGram;
    if (kcal > 0) parts.push({ ...part, kcal });
  };
  if (has('protein'))
    add({ key: 'protein', family: 'protein', part: false, label: 'Protein', grams: protein }, 4);
  if (has('carbs')) {
    const withSugar = has('sugars');
    add(
      {
        key: 'carbs',
        family: 'carbs',
        part: false,
        label: withSugar ? 'Other carbs' : 'Carbs',
        grams: withSugar ? carbs - sugars : carbs,
      },
      4,
    );
  }
  if (has('sugars'))
    add({ key: 'sugars', family: 'carbs', part: true, label: 'Sugar', grams: sugars }, 4);
  if (has('fat')) {
    const withSaturates = has('saturated_fat');
    add(
      {
        key: 'fat',
        family: 'fat',
        part: false,
        label: withSaturates ? 'Other fat' : 'Fat',
        grams: withSaturates ? fat - saturated : fat,
      },
      9,
    );
  }
  if (has('saturated_fat'))
    add(
      { key: 'saturated_fat', family: 'fat', part: true, label: 'Saturates', grams: saturated },
      9,
    );
  const rest = total - parts.reduce((sum, p) => sum + p.kcal, 0);
  if (rest > total * 1e-6)
    parts.push({ key: 'rest', family: 'rest', part: false, label: 'Rest', kcal: rest });

  // Largest remainder, so the shown percentages add up to exactly 100.
  const exact = parts.map((p) => (p.kcal / total) * 100);
  const pct = exact.map(Math.floor);
  const order = exact
    .map((v, i) => ({ i, r: v - Math.floor(v) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  const missing = 100 - pct.reduce((a, b) => a + b, 0);
  for (let k = 0; k < missing; k++) pct[order[k % order.length]!.i]! += 1;
  return parts.map((p, i) => ({ ...p, pct: pct[i]! }));
}

/** "12.5 g", "250 kcal": one decimal under 10, whole numbers above. */
/** One nutrient of an entry or a total; energy also from kJ when only that is printed. */
export function nutrientValue(
  n: Nutrition | NutritionTotal | null | undefined,
  key: NutrientKey,
): number | undefined {
  if (!n) return undefined;
  if (key === 'energy_kcal' || key === 'energy_kj') {
    const kcal = energyKcal(n as Nutrition);
    return key === 'energy_kj' && kcal !== undefined ? kcal * KJ_PER_KCAL : kcal;
  }
  const v = (n as Nutrition)[key];
  return typeof v === 'number' ? v : undefined;
}

export function nutrientUnit(key: NutrientKey): 'kcal' | 'kJ' | 'g' {
  return NUTRIENTS.find((n) => n.key === key)?.unit ?? (key === 'energy_kj' ? 'kJ' : 'g');
}

export function formatNutrient(value: number | undefined, unit: string): string {
  if (value === undefined || Number.isNaN(value)) return '–';
  const v = Math.abs(value) < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  return `${String(v)} ${unit}`;
}

/** Foods we log nutrition for (cleaning products are used up, not eaten). */
export const EDIBLE_CATEGORIES = new Set(['food', 'drinks', 'dairy', 'produce', 'frozen']);
