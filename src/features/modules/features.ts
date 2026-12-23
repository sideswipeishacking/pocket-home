/**
 * What the app shows is the person's choice. Every page, section and number outside the core
 * (Today's tasks, Home's rooms and the scanner) is a switch here, on unless said otherwise.
 * Choices live in household_settings.preferences (synced); XP keeps its own column and sounds
 * stay per phone, so those two are read from where they always were.
 *
 * Pure functions only: the hook and the writes are in ./useFeatures.ts.
 */
import type { HouseholdSettings, Nutrition, Preferences } from '@/db/schema';
import {
  formatNutrient,
  NUTRIENT_SHORT,
  NUTRIENTS,
  nutrientUnit,
  nutrientValue,
  type NutrientKey,
  type NutritionTotal,
} from '@/features/food/nutrition';

export { NUTRIENT_SHORT };

export type FeatureGroup =
  'pages' | 'today' | 'tasks' | 'home' | 'scan' | 'food' | 'money' | 'feel';

export const FEATURE_GROUPS: readonly { key: FeatureGroup; title: string; hint: string }[] = [
  { key: 'pages', title: 'Pages', hint: 'Today, Home and Scan are always there.' },
  { key: 'today', title: 'Today', hint: 'Your tasks for the day always show.' },
  { key: 'tasks', title: 'Tasks and reminders', hint: 'Off also stops their reminders.' },
  { key: 'home', title: 'Home', hint: 'Your rooms and what is in them always show.' },
  { key: 'scan', title: 'Scan', hint: 'Scanning what you used or bought always works.' },
  { key: 'food', title: 'Food and nutrition', hint: '' },
  { key: 'money', title: 'Shop and money', hint: '' },
  { key: 'feel', title: 'Rewards and feel', hint: '' },
];

type Def = {
  id: string;
  group: FeatureGroup;
  label: string;
  description: string;
  /** Off until switched on (default: on). */
  optIn?: boolean;
  /** Only shown, and only on, while this one is on. */
  parent?: string;
  /** Kept in household_settings.xp_enabled. */
  xpColumn?: boolean;
  /** Kept on this phone only (meta table, '1' or '0'; missing means the default). */
  meta?: string;
};

export const FEATURES = [
  // Pages
  {
    id: 'food',
    group: 'pages',
    label: 'Food',
    description: 'What you eat, meals and nutrition. Off: using something only changes the stock.',
  },
  { id: 'shop', group: 'pages', label: 'Shop', description: 'Shopping lists.' },
  {
    id: 'money',
    group: 'pages',
    label: 'Money',
    description: 'Receipts, spending and budgets.',
  },
  {
    id: 'car',
    group: 'pages',
    label: 'Car',
    description:
      'Your cars with their documents, Pickerl, service and insurance dates and running costs. Shows as a card on Home.',
  },
  // Today
  {
    id: 'today.progress',
    group: 'today',
    label: 'Daily progress',
    description: 'The ring with how much of today is done, and your level.',
  },
  {
    id: 'today.running_low',
    group: 'today',
    label: 'Stock alerts',
    description: 'Products that are low or out, on Today and on the widgets.',
  },
  {
    id: 'today.greeting',
    group: 'today',
    label: 'Morning greeting',
    description: 'A short hello the first time you open the app each day.',
  },
  {
    id: 'today.reminder_hint',
    group: 'today',
    label: 'Reminder hint',
    description: 'The note that shows while reminders are turned off.',
  },
  // Tasks
  {
    id: 'airing',
    group: 'tasks',
    label: 'Airing',
    description: 'Times to air the rooms, on Today, in reminders and on widgets.',
  },
  {
    id: 'bins',
    group: 'tasks',
    label: 'Bin days',
    description: 'Bin and collection reminders.',
  },
  {
    id: 'weekend',
    group: 'tasks',
    label: 'Weekend prep',
    description: 'The checklist on Thursday and Friday for the weekend’s tasks.',
  },
  // Home
  {
    id: 'home.house',
    group: 'home',
    label: 'House picture',
    description: 'The animated house. Off shows only the room cards and saves battery.',
  },
  {
    id: 'home.running_low',
    group: 'home',
    label: 'Running low',
    description: 'The list of low and empty products under your rooms.',
  },
  {
    id: 'home.review',
    group: 'home',
    label: 'Review later',
    description: 'Products saved as unidentified, waiting for a name.',
  },
  // Scan
  {
    id: 'scan.open_first',
    group: 'scan',
    label: 'Open on the scanner',
    description: 'On this phone, start in the scanner, and again after 10 minutes away.',
    optIn: true,
    meta: 'open_scanner',
  },
  {
    id: 'scan.lookup',
    group: 'scan',
    label: 'Look up new barcodes',
    description:
      'Ask Open Food Facts about barcodes your home doesn’t know yet. Off: no barcode leaves the phone.',
  },
  {
    id: 'scan.photos',
    group: 'scan',
    label: 'Read labels from photos',
    description: 'Fill in a new product from photos of its front and back, read on the phone.',
  },
  // Food
  {
    id: 'food.meals',
    group: 'food',
    label: 'Meals',
    description: 'Group what you eat into breakfast, lunch, dinner and snacks.',
    parent: 'food',
  },
  {
    id: 'food.recent',
    group: 'food',
    label: 'Use again',
    description: 'Products you used lately, one tap away on the Food page.',
    parent: 'food',
  },
  {
    id: 'food.nutrition',
    group: 'food',
    label: 'Nutrition numbers',
    description: 'Calories and nutrients on the Food page, in the scanner and in the overview.',
    parent: 'food',
  },
  {
    id: 'food.macro_bar',
    group: 'food',
    label: 'Calorie split',
    description:
      'A coloured bar of where the calories come from, split by the protein, carbs, sugar, fat and saturates you picked.',
    parent: 'food.nutrition',
  },
  {
    id: 'food.kcal_limit',
    group: 'food',
    label: 'Daily calorie limit',
    description: 'Show calories against a daily limit you set.',
    parent: 'food.nutrition',
    optIn: true,
  },
  // Shop and money
  {
    id: 'shop.prices',
    group: 'money',
    label: 'Prices and trip budgets',
    description: 'Prices, totals and budgets on shopping lists.',
    parent: 'shop',
  },
  {
    id: 'money.budget',
    group: 'money',
    label: 'Monthly budget',
    description: 'A spending limit for each month.',
    parent: 'money',
  },
  {
    id: 'money.history',
    group: 'money',
    label: 'Spending history',
    description: 'The chart of the last six months.',
    parent: 'money',
  },
  // Rewards and feel
  {
    id: 'xp',
    group: 'feel',
    label: 'XP and levels',
    description: 'Earn XP for what you finish and unlock things for your house.',
    xpColumn: true,
  },
  {
    id: 'celebrations',
    group: 'feel',
    label: 'Celebrations',
    description: 'Confetti and pixel bursts when you finish things.',
  },
  {
    id: 'haptics',
    group: 'feel',
    label: 'Vibration',
    description: 'A short buzz when you tick, scan or slide.',
  },
  {
    id: 'sounds',
    group: 'feel',
    label: 'Sounds on this phone',
    description: 'Short chimes when you tick things off and level up.',
    meta: 'sfx_enabled',
  },
] as const satisfies readonly Def[];

export type FeatureId = (typeof FEATURES)[number]['id'];
export type FeatureDef = Def & { id: FeatureId };

const byId = new Map<string, FeatureDef>(FEATURES.map((f) => [f.id, f as FeatureDef]));

export function featureDef(id: FeatureId): FeatureDef {
  return byId.get(id)!;
}

/** The core that can't be switched off, shown as locked rows. */
export const CORE: readonly { label: string; description: string }[] = [
  { label: 'Today', description: 'Your tasks for the day.' },
  { label: 'Home', description: 'Your rooms and what is in them.' },
  { label: 'Scan', description: 'Scan what you used or bought.' },
];

/** All nutrients, in label order, as the overview offers them. */
export const OVERVIEW_NUTRIENTS: readonly NutrientKey[] = NUTRIENTS.map((n) => n.key);

/** The number shown big: calories when chosen, otherwise the first chosen nutrient. */
export function headlineNutrient(chosen: readonly NutrientKey[]): NutrientKey | null {
  return chosen.includes('energy_kcal') ? 'energy_kcal' : (chosen[0] ?? null);
}

/** "320 kcal · 12 g protein": the chosen nutrients of an entry, those with a value. */
export function nutrientSummary(
  n: Nutrition | NutritionTotal | null | undefined,
  keys: readonly NutrientKey[],
  max = 2,
): string | null {
  const parts: string[] = [];
  for (const key of keys) {
    const v = nutrientValue(n, key);
    if (v === undefined) continue;
    const unit = nutrientUnit(key);
    parts.push(
      unit === 'g'
        ? `${formatNutrient(v, 'g')} ${NUTRIENT_SHORT[key].toLowerCase()}`
        : `${Math.round(v).toLocaleString()} ${unit}`,
    );
    if (parts.length >= max) break;
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export const KCAL_LIMIT_DEFAULT = 2000;
export const KCAL_LIMIT_RANGE = { min: 1000, max: 4500, step: 50 } as const;

export type FeatureState = {
  /** Whether each feature is on, its parents included. */
  on: Record<FeatureId, boolean>;
  /** Its own switch, ignoring parents (for the settings rows). */
  own: Record<FeatureId, boolean>;
  /** Nutrients to show in overviews, in label order. */
  nutrients: NutrientKey[];
  /** The daily calorie limit while that feature is on, otherwise null. */
  kcalLimit: number | null;
  /** The limit the slider shows, also while the feature is off. */
  kcalLimitValue: number;
};

type Inputs = {
  settings: Pick<HouseholdSettings, 'xp_enabled' | 'preferences' | 'nutrition_targets'>;
  /** The phone's own stored values for the features kept there, by meta key. */
  meta: (key: string) => string | null;
};

/** The meta keys features keep on the phone. */
export const META_KEYS: readonly string[] = (FEATURES as readonly FeatureDef[]).flatMap((f) =>
  f.meta ? [f.meta] : [],
);

/** Everything the app needs to know about what to show, from the stored choices. */
export function featureState({ settings, meta }: Inputs): FeatureState {
  const prefs: Preferences = settings.preferences ?? {};
  const stored = prefs.features ?? {};
  const own = {} as Record<FeatureId, boolean>;
  for (const f of FEATURES as readonly FeatureDef[]) {
    if (f.xpColumn) own[f.id] = settings.xp_enabled;
    else if (f.meta) {
      const value = meta(f.meta);
      own[f.id] = value === '1' ? true : value === '0' ? false : !f.optIn;
    } else {
      const value = stored[f.id];
      own[f.id] = typeof value === 'boolean' ? value : !f.optIn;
    }
  }
  const on = {} as Record<FeatureId, boolean>;
  const resolve = (id: FeatureId): boolean => {
    if (id in on) return on[id];
    const def = featureDef(id);
    const value = own[id] && (def.parent ? resolve(def.parent as FeatureId) : true);
    on[id] = value;
    return value;
  };
  for (const f of FEATURES) resolve(f.id);

  const chosen = Array.isArray(prefs.nutrients)
    ? OVERVIEW_NUTRIENTS.filter((k) => prefs.nutrients!.includes(k))
    : [...OVERVIEW_NUTRIENTS];
  const kcalLimitValue = clampLimit(
    prefs.kcal_limit ?? settings.nutrition_targets?.energy_kcal ?? KCAL_LIMIT_DEFAULT,
  );
  return {
    on,
    own,
    nutrients: chosen,
    kcalLimit: on['food.kcal_limit'] ? kcalLimitValue : null,
    kcalLimitValue,
  };
}

function clampLimit(n: number): number {
  if (!Number.isFinite(n)) return KCAL_LIMIT_DEFAULT;
  const { min, max, step } = KCAL_LIMIT_RANGE;
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
}

/** The preferences after switching one feature (for features kept in preferences). */
export function withFeature(prefs: Preferences | null, id: FeatureId, value: boolean): Preferences {
  const current = prefs ?? {};
  return { ...current, features: { ...current.features, [id]: value } };
}

export function withNutrients(
  prefs: Preferences | null,
  keys: readonly NutrientKey[],
): Preferences {
  return { ...(prefs ?? {}), nutrients: OVERVIEW_NUTRIENTS.filter((k) => keys.includes(k)) };
}

export function withKcalLimit(prefs: Preferences | null, limit: number): Preferences {
  return { ...(prefs ?? {}), kcal_limit: clampLimit(limit) };
}

/** Schedule kinds each task switch hides (chores.kind). Other kinds always show. */
export function taskKindShown(kind: string, on: Record<FeatureId, boolean>): boolean {
  if (kind.startsWith('airing')) return on.airing;
  if (kind === 'bins' || kind === 'collection') return on.bins;
  if (kind.startsWith('weekend_prep')) return on.weekend;
  return true;
}

/** Nutrition targets as the overview uses them: the calorie limit only while it is on. */
export function effectiveTargets(
  targets: HouseholdSettings['nutrition_targets'],
  state: Pick<FeatureState, 'kcalLimit'>,
): HouseholdSettings['nutrition_targets'] {
  const rest = { ...(targets ?? {}) };
  delete rest.energy_kcal;
  delete rest.energy_kj;
  if (state.kcalLimit !== null) rest.energy_kcal = state.kcalLimit;
  return Object.keys(rest).length > 0 ? rest : null;
}
