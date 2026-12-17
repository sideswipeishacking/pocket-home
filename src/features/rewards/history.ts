/** Reads what XP is computed from out of the local database (see xp.ts for the rules). */
import { eq, gte, isNotNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { choreOccurrences, foodLogs, meals, products, receipts } from '@/db/schema';

import { summariseXp, type XpHistory, type XpSummary } from './xp';

/** A table another feature adds may be missing on an old local schema: count it as empty. */
function safe<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    return fallback;
  }
}

export function readXpHistory(): XpHistory {
  const db = getDb();
  const occurrences = db
    .select({
      completed_at: choreOccurrences.completed_at,
      checklist_done: choreOccurrences.checklist_done,
    })
    .from(choreOccurrences)
    .all();
  const tasks: string[] = [];
  let checklistSteps = 0;
  for (const o of occurrences) {
    if (o.completed_at) tasks.push(o.completed_at);
    checklistSteps += Array.isArray(o.checklist_done) ? o.checklist_done.length : 0;
  }
  return {
    tasks,
    checklistSteps,
    meals: safe(
      () =>
        db
          .select({ at: meals.eaten_at })
          .from(meals)
          .all()
          .map((r) => r.at),
      [],
    ),
    foods: safe(
      () =>
        db
          .select({ at: foodLogs.eaten_at })
          .from(foodLogs)
          .all()
          .map((r) => r.at),
      [],
    ),
    receipts: safe(
      () =>
        db
          .select({ confirmed: receipts.confirmed_at, created: receipts.created_at })
          .from(receipts)
          .where(eq(receipts.parse_state, 'confirmed'))
          .all()
          .map((r) => r.confirmed ?? r.created),
      [],
    ),
    products: safe(
      () =>
        db
          .select({ at: products.created_at })
          .from(products)
          .where(isNotNull(products.created_at))
          .all()
          .map((r) => r.at),
      [],
    ),
  };
}

/** completed_at of task occurrences finished since `sinceIso` (for the daily greeting). */
export function readCompletedSince(sinceIso: string): string[] {
  return getDb()
    .select({ at: choreOccurrences.completed_at })
    .from(choreOccurrences)
    .where(gte(choreOccurrences.completed_at, sinceIso))
    .all()
    .flatMap((r) => (r.at ? [r.at] : []));
}

export function readXp(): XpSummary {
  return summariseXp(readXpHistory());
}

/** The tables XP is read from, for useDbQuery. */
export const XP_TABLES = [
  'chore_occurrences',
  'meals',
  'food_logs',
  'receipts',
  'products',
  'household_settings',
] as const;
