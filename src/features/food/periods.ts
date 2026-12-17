/**
 * Time ranges for the nutrition overview, in the phone's local time. A range is [from, to): from
 * midnight of the first day to midnight after the last. Weeks start on Monday (ISO, as in Austria).
 */
import type { FoodLog } from '@/db/schema';

import { sumNutrition, type NutritionTotal } from './nutrition';

export type PeriodKind = 'day' | 'week' | 'month' | 'custom';
export type Period = { kind: PeriodKind; from: Date; to: Date };

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Local calendar key, "2026-12-17". */
export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fromDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function periodFor(kind: Exclude<PeriodKind, 'custom'>, anchor: Date): Period {
  const day = startOfDay(anchor);
  if (kind === 'day') return { kind, from: day, to: addDays(day, 1) };
  if (kind === 'week') {
    const offset = (day.getDay() + 6) % 7; // Monday = 0
    const from = addDays(day, -offset);
    return { kind, from, to: addDays(from, 7) };
  }
  const from = new Date(day.getFullYear(), day.getMonth(), 1);
  return { kind, from, to: new Date(day.getFullYear(), day.getMonth() + 1, 1) };
}

/** A custom range, both days included, in either order. */
export function customPeriod(a: Date, b: Date): Period {
  const [first, last] = a <= b ? [a, b] : [b, a];
  return { kind: 'custom', from: startOfDay(first), to: addDays(startOfDay(last), 1) };
}

/** The same kind of period before or after this one. A custom range moves by its own length. */
export function shiftPeriod(p: Period, by: number): Period {
  if (p.kind === 'day') return periodFor('day', addDays(p.from, by));
  if (p.kind === 'week') return periodFor('week', addDays(p.from, 7 * by));
  if (p.kind === 'month')
    return periodFor('month', new Date(p.from.getFullYear(), p.from.getMonth() + by, 1));
  const length = daysIn(p);
  return customPeriod(addDays(p.from, length * by), addDays(p.to, length * by - 1));
}

export function daysIn(p: Period): number {
  return Math.round((startOfDay(p.to).getTime() - startOfDay(p.from).getTime()) / 86_400_000);
}

export function containsToday(p: Period, now = new Date()): boolean {
  return now >= p.from && now < p.to;
}

export function periodLabel(p: Period, now = new Date()): string {
  const sameYear = p.from.getFullYear() === now.getFullYear();
  const short: Intl.DateTimeFormatOptions = sameYear
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  if (p.kind === 'day') {
    if (dayKey(p.from) === dayKey(now)) return 'Today';
    if (dayKey(p.from) === dayKey(addDays(now, -1))) return 'Yesterday';
    return p.from.toLocaleDateString(undefined, { weekday: 'short', ...short });
  }
  if (p.kind === 'month')
    return p.from.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const last = addDays(p.to, -1);
  const prefix = p.kind === 'week' && containsToday(p, now) ? 'This week · ' : '';
  // "Dec 14 – 20" rather than "Dec 14 – Dec 20" where the engine can format ranges.
  const format = new Intl.DateTimeFormat(undefined, short);
  const range =
    typeof format.formatRange === 'function'
      ? format.formatRange(p.from, last)
      : `${format.format(p.from)} – ${format.format(last)}`;
  return `${prefix}${range}`;
}

export type DayTotal = { key: string; date: Date; total: NutritionTotal };

/** One total per day of the period (days without entries included, with 0 entries). */
export function dailyTotals(p: Period, logs: readonly Pick<FoodLog, 'eaten_at' | 'nutrition'>[]) {
  const byDay = new Map<string, Pick<FoodLog, 'nutrition'>[]>();
  for (const log of logs) {
    const key = dayKey(new Date(log.eaten_at));
    const list = byDay.get(key) ?? [];
    list.push(log);
    byDay.set(key, list);
  }
  const out: DayTotal[] = [];
  for (let d = p.from; d < p.to; d = addDays(d, 1)) {
    const key = dayKey(d);
    out.push({ key, date: d, total: sumNutrition((byDay.get(key) ?? []).map((l) => l.nutrition)) });
  }
  return out;
}

/** Average per logged day (days without any entry don't pull the average down). */
export function averagePerLoggedDay(days: readonly DayTotal[]): NutritionTotal | null {
  const logged = days.filter((d) => d.total.entries > 0);
  if (logged.length === 0) return null;
  const sum: NutritionTotal = { energy_kcal: 0, entries: 0, unknown: 0 };
  for (const d of logged) {
    sum.energy_kcal += d.total.energy_kcal;
    sum.entries += d.total.entries;
    sum.unknown += d.total.unknown;
    for (const key of [
      'fat',
      'saturated_fat',
      'carbs',
      'sugars',
      'fiber',
      'protein',
      'salt',
    ] as const) {
      const v = d.total[key];
      if (typeof v === 'number') sum[key] = (sum[key] ?? 0) + v;
    }
  }
  const n = logged.length;
  const avg: NutritionTotal = {
    energy_kcal: Math.round(sum.energy_kcal / n),
    entries: sum.entries,
    unknown: sum.unknown,
  };
  for (const key of [
    'fat',
    'saturated_fat',
    'carbs',
    'sugars',
    'fiber',
    'protein',
    'salt',
  ] as const) {
    const v = sum[key];
    if (typeof v === 'number') avg[key] = Math.round((v / n) * 10) / 10;
  }
  return avg;
}
