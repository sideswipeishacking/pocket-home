/**
 * Using things up and logging food. One "use" is one stock event (taken from the open pack first)
 * plus, for food and drinks, one food log entry whose nutrition is fixed at that moment. Meals
 * group entries; the active meal (if any) collects everything used until it is finished.
 */
import { and, asc, desc, eq, gte, lt } from 'drizzle-orm';
import { create } from 'zustand';

import { getDb } from '@/db/client';
import { newId, nowIso } from '@/db/ids';
import { commit, type Change } from '@/db/mutate';
import {
  foodLogs,
  meals,
  products,
  stockItems,
  type FoodLog,
  type Meal,
  type MealType,
  type Nutrition,
  type Product,
  type StockItem,
} from '@/db/schema';
import { readMeta, writeMeta } from '@/db/sync';
import { eventChanges } from '@/features/inventory/repo';
import { featureOn } from '@/features/modules/useFeatures';
import { currentUserId } from '@/lib/user';

import { DAILY_CAPS, XP_RULES } from '@/features/rewards/xp';

import { EDIBLE_CATEGORIES, scaleNutrition } from './nutrition';
import { deltasForUse, resolveAmount, type UseUnit } from './use-math';

export const isEdible = (product: Pick<Product, 'category'>) =>
  EDIBLE_CATEGORIES.has(product.category);

export const MEAL_TYPES: readonly { type: MealType; label: string }[] = [
  { type: 'breakfast', label: 'Breakfast' },
  { type: 'lunch', label: 'Lunch' },
  { type: 'dinner', label: 'Dinner' },
  { type: 'snack', label: 'Snack' },
  { type: 'other', label: 'Other' },
];

export const mealLabel = (type: MealType) =>
  MEAL_TYPES.find((m) => m.type === type)?.label ?? 'Meal';

/** The meal that fits the time of day (local clock). */
export function mealTypeFor(at = new Date()): MealType {
  const m = at.getHours() * 60 + at.getMinutes();
  if (m >= 5 * 60 && m < 10 * 60 + 30) return 'breakfast';
  if (m >= 10 * 60 + 30 && m < 14 * 60 + 30) return 'lunch';
  if (m >= 17 * 60 + 30 && m < 22 * 60) return 'dinner';
  return 'snack';
}

// Active meal ------------------------------------------------------------------------------------

type ActiveMeal = { id: string; type: MealType; title: string } | null;

const META_KEY = 'active_meal';

function loadActive(): ActiveMeal {
  try {
    const raw = readMeta(META_KEY);
    return raw ? (JSON.parse(raw) as ActiveMeal) : null;
  } catch {
    return null;
  }
}

export const useActiveMeal = create<{ meal: ActiveMeal; loaded: boolean }>(() => ({
  meal: null,
  loaded: false,
}));

/** Read the active meal from the local DB once (after sign-in the DB is ready). */
export function hydrateActiveMeal(): void {
  if (useActiveMeal.getState().loaded) return;
  const meal = loadActive();
  // A meal deleted elsewhere is no longer active.
  const exists = meal && getDb().select().from(meals).where(eq(meals.id, meal.id)).get();
  useActiveMeal.setState({ meal: exists ? meal : null, loaded: true });
}

function setActive(meal: ActiveMeal) {
  writeMeta(META_KEY, meal ? JSON.stringify(meal) : '');
  useActiveMeal.setState({ meal, loaded: true });
}

/** Start a meal; everything used until it is finished goes into it. */
export function startMeal(type: MealType, title?: string, at = new Date()): string {
  const id = newId();
  const name = title?.trim() || mealLabel(type);
  commit([
    {
      entity: 'meals',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        title: name,
        meal_type: type,
        eaten_at: at.toISOString(),
        note: null,
        created_at: nowIso(),
      },
    },
  ]);
  setActive({ id, type, title: name });
  return id;
}

/** Make an existing meal the active one again ("add more to this meal"). */
export function resumeMeal(meal: Pick<Meal, 'id' | 'meal_type' | 'title'>): void {
  setActive({ id: meal.id, type: meal.meal_type, title: meal.title });
}

export function finishMeal(): Meal | null {
  const active = useActiveMeal.getState().meal;
  setActive(null);
  if (!active) return null;
  const meal = getDb().select().from(meals).where(eq(meals.id, active.id)).get() ?? null;
  // An empty meal is dropped rather than kept as noise.
  if (meal && queryMealLogs(meal.id).length === 0) {
    commit([{ entity: 'meals', op: 'delete', key: { id: meal.id } }]);
    return null;
  }
  return meal;
}

export function updateMeal(
  id: string,
  values: Partial<Pick<Meal, 'title' | 'meal_type' | 'eaten_at' | 'note'>>,
) {
  commit([{ entity: 'meals', op: 'patch', key: { id }, values }]);
  const active = useActiveMeal.getState().meal;
  if (active?.id === id)
    setActive({
      ...active,
      title: values.title ?? active.title,
      type: values.meal_type ?? active.type,
    });
}

export function deleteMeal(id: string) {
  const logs = queryMealLogs(id);
  commit([
    ...logs.map((l) => ({
      entity: 'food_logs' as const,
      op: 'delete' as const,
      key: { id: l.id },
    })),
    { entity: 'meals', op: 'delete', key: { id } },
  ]);
  if (useActiveMeal.getState().meal?.id === id) setActive(null);
}

// Using things -----------------------------------------------------------------------------------

/** The stock item to take from: an open pack first, then the most unopened, counted before not. */
export function pickStockItem(
  productId: string,
  preferredItemId?: string | null,
): StockItem | null {
  const rows = getDb().select().from(stockItems).where(eq(stockItems.product_id, productId)).all();
  if (preferredItemId) {
    const preferred = rows.find((r) => r.id === preferredItemId);
    if (preferred) return preferred;
  }
  return (
    rows
      .slice()
      .sort(
        (a, b) =>
          Number(b.state !== 'unknown') - Number(a.state !== 'unknown') ||
          Number(b.open_fraction > 0) - Number(a.open_fraction > 0) ||
          b.unopened + b.open_fraction - (a.unopened + a.open_fraction),
      )[0] ?? null
  );
}

export type ConsumeInput = {
  productId: string;
  amount: number;
  unit: UseUnit;
  itemId?: string | null;
  /** Put it in this meal (default: the active meal, if any). Pass null for none. */
  mealId?: string | null;
  at?: Date;
};

export type ConsumeResult = {
  logId: string | null;
  packs: number | null;
  grams: number | null;
  nutrition: Nutrition | null;
  /** Packs asked for that weren't in stock. */
  shortfall: number;
  /** Undo this use (stock and log), e.g. from a toast. */
  undo: () => void;
};

export function consumeProduct(input: ConsumeInput): ConsumeResult | null {
  const db = getDb();
  const product = db.select().from(products).where(eq(products.id, input.productId)).get();
  if (!product || !(input.amount > 0)) return null;
  const at = (input.at ?? new Date()).toISOString();
  const { packs, grams } = resolveAmount(product, input.amount, input.unit);
  const item = pickStockItem(product.id, input.itemId);
  const changes: Change[] = [];
  let shortfall = 0;
  let undoStock: (() => Change[]) | null = null;
  if (item && packs !== null && packs > 0) {
    const d = deltasForUse(item, packs);
    shortfall = d.shortfall;
    if (d.delta_unopened !== 0 || d.delta_open !== 0) {
      changes.push(
        ...eventChanges(item, product.min_unopened, d.delta_unopened, d.delta_open, 'used'),
      );
      undoStock = () => {
        const now = db.select().from(stockItems).where(eq(stockItems.id, item.id)).get();
        return now
          ? eventChanges(now, product.min_unopened, -d.delta_unopened, -d.delta_open, 'undo_use')
          : [];
      };
    }
  }
  // With Food turned off, using something only changes the stock; without Meals, no meal.
  const logFood = isEdible(product) && featureOn('food');
  const mealId =
    !logFood || !featureOn('food.meals')
      ? null
      : input.mealId === undefined
        ? (useActiveMeal.getState().meal?.id ?? null)
        : input.mealId;
  let logId: string | null = null;
  const nutrition = logFood ? scaleNutrition(product.nutrition, grams) : null;
  if (logFood) {
    logId = newId();
    changes.push({
      entity: 'food_logs',
      op: 'put',
      row: {
        id: logId,
        user_id: currentUserId(),
        product_id: product.id,
        meal_id: mealId,
        stock_item_id: item?.id ?? null,
        title: product.name,
        amount: input.amount,
        unit: input.unit,
        grams,
        nutrition,
        eaten_at: at,
        created_at: nowIso(),
      },
    });
  }
  if (changes.length === 0) return null;
  commit(changes);
  const createdLog = logId;
  return {
    logId,
    packs,
    grams,
    nutrition,
    shortfall,
    undo: () => {
      const back: Change[] = undoStock ? undoStock() : [];
      if (createdLog) back.push({ entity: 'food_logs', op: 'delete', key: { id: createdLog } });
      commit(back);
    },
  };
}

/** Remove a log entry; optionally put the amount back into stock. */
export function deleteLog(log: FoodLog, restock: boolean): void {
  const changes: Change[] = [{ entity: 'food_logs', op: 'delete', key: { id: log.id } }];
  if (restock && log.product_id) {
    const product = getDb().select().from(products).where(eq(products.id, log.product_id)).get();
    const item = log.stock_item_id
      ? getDb().select().from(stockItems).where(eq(stockItems.id, log.stock_item_id)).get()
      : pickStockItem(log.product_id);
    if (product && item) {
      const { packs } = resolveAmount(product, log.amount, log.unit as UseUnit);
      if (packs && packs > 0) {
        // Whole packs go back unopened; a part goes back into the open pack (up to full).
        const whole = Math.floor(packs);
        const part = Math.round((packs - whole) * 1000) / 1000;
        const intoOpen = Math.min(part, 1 - item.open_fraction);
        changes.push(...eventChanges(item, product.min_unopened, whole, intoOpen, 'undo_use'));
      }
    }
  }
  commit(changes);
}

export function updateLogAmount(log: FoodLog, amount: number): void {
  if (!(amount > 0)) return;
  const product = log.product_id
    ? getDb().select().from(products).where(eq(products.id, log.product_id)).get()
    : null;
  const { grams } = product
    ? resolveAmount(product, amount, log.unit as UseUnit)
    : { grams: log.unit === 'g' || log.unit === 'ml' ? amount : null };
  const nutrition =
    product && isEdible(product)
      ? scaleNutrition(product.nutrition, grams)
      : log.nutrition && log.grams && grams
        ? scaleNutrition(
            Object.fromEntries(
              Object.entries(log.nutrition).map(([k, v]) => [
                k,
                ((v as number) * 100) / log.grams!,
              ]),
            ) as Nutrition,
            grams,
          )
        : null;
  commit([
    { entity: 'food_logs', op: 'patch', key: { id: log.id }, values: { amount, grams, nutrition } },
  ]);
}

// Reading ----------------------------------------------------------------------------------------

export function queryLogs(from: Date, to: Date): FoodLog[] {
  return getDb()
    .select()
    .from(foodLogs)
    .where(and(gte(foodLogs.eaten_at, from.toISOString()), lt(foodLogs.eaten_at, to.toISOString())))
    .orderBy(asc(foodLogs.eaten_at))
    .all();
}

export function queryMeals(from: Date, to: Date): Meal[] {
  return getDb()
    .select()
    .from(meals)
    .where(and(gte(meals.eaten_at, from.toISOString()), lt(meals.eaten_at, to.toISOString())))
    .orderBy(asc(meals.eaten_at))
    .all();
}

export function queryMeal(id: string): Meal | null {
  return getDb().select().from(meals).where(eq(meals.id, id)).get() ?? null;
}

export function queryMealLogs(mealId: string): FoodLog[] {
  return getDb()
    .select()
    .from(foodLogs)
    .where(eq(foodLogs.meal_id, mealId))
    .orderBy(asc(foodLogs.eaten_at))
    .all();
}

/** Products used most recently (for one-tap "use again"), newest first, distinct. */
export function recentProducts(limit = 8): Product[] {
  const logs = getDb().select().from(foodLogs).orderBy(desc(foodLogs.eaten_at)).limit(80).all();
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const l of logs) {
    if (l.product_id && !seen.has(l.product_id)) {
      seen.add(l.product_id);
      ids.push(l.product_id);
    }
    if (ids.length >= limit) break;
  }
  const all = new Map(
    getDb()
      .select()
      .from(products)
      .all()
      .map((p) => [p.id, p]),
  );
  return ids.map((id) => all.get(id)).filter((p): p is Product => !!p);
}

/** Products in stock (counted and not out), food first, for the "use something" picker. */
export function usableProducts(): { product: Product; item: StockItem }[] {
  const rows = getDb()
    .select({ product: products, item: stockItems })
    .from(stockItems)
    .innerJoin(products, eq(products.id, stockItems.product_id))
    .orderBy(asc(products.name))
    .all();
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (seen.has(r.product.id)) return false;
      seen.add(r.product.id);
      return true;
    })
    .sort(
      (a, b) =>
        Number(isEdible(b.product)) - Number(isEdible(a.product)) ||
        Number(b.item.state !== 'out') - Number(a.item.state !== 'out') ||
        a.product.name.localeCompare(b.product.name),
    );
}

/**
 * XP a new food log or meal earns right now: its XP_RULES amount while today's count (UTC day,
 * as in src/features/rewards/xp.ts) is within the daily cap, else 0. For the "+N XP" label only;
 * the real total is always recomputed from the rows.
 */
export function xpForNewEntry(kind: 'food' | 'meal'): number {
  const from = new Date();
  from.setUTCHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + 86_400_000);
  const count =
    kind === 'food'
      ? queryLogs(from, to).length
      : getDb()
          .select({ id: meals.id })
          .from(meals)
          .where(and(gte(meals.eaten_at, from.toISOString()), lt(meals.eaten_at, to.toISOString())))
          .all().length;
  return count <= DAILY_CAPS[kind] ? XP_RULES[kind] : 0;
}
