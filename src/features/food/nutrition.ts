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

/** Share of energy from protein, carbohydrate and fat (4/4/9 kcal per gram), in percent. */
export function macroSplit(
  n: Pick<Nutrition, 'protein' | 'carbs' | 'fat'>,
): { protein: number; carbs: number; fat: number } | null {
  const p = (n.protein ?? 0) * 4;
  const c = (n.carbs ?? 0) * 4;
  const f = (n.fat ?? 0) * 9;
  const sum = p + c + f;
  if (sum <= 0) return null;
  return {
    protein: Math.round((p / sum) * 100),
    carbs: Math.round((c / sum) * 100),
    fat: Math.round((f / sum) * 100),
  };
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
