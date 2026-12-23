/** Running-cost sums (pure): totals by kind, per month, per km and consumption. */
import type { CarCost, CarCostKind } from '@/db/schema';

import { addMonths, daysBetween } from './rules';

export type CostSummary = {
  totalCents: number;
  count: number;
  byKind: { kind: CarCostKind; cents: number }[];
  perMonthCents: number | null;
  perKmCents: number | null;
  litresPer100: number | null;
  kwhPer100: number | null;
  entries: CarCost[];
};

type CostLike = Pick<
  CarCost,
  'id' | 'kind' | 'spent_on' | 'amount_cents' | 'odometer_km' | 'litres' | 'kwh'
> &
  Partial<CarCost>;

/** Over the last `months` (null: everything). */
export function costSummary(
  costs: readonly CostLike[],
  today: string,
  months: number | null,
): CostSummary {
  const from = months ? addMonths(today, -months) : '0000-00-00';
  const entries = costs
    .filter((c) => c.spent_on > from && c.spent_on <= today)
    .sort((a, b) => (a.spent_on < b.spent_on ? 1 : a.spent_on > b.spent_on ? -1 : 0));
  const totals = new Map<CarCostKind, number>();
  let totalCents = 0;
  for (const c of entries) {
    totalCents += c.amount_cents;
    totals.set(c.kind, (totals.get(c.kind) ?? 0) + c.amount_cents);
  }
  const byKind = [...totals.entries()]
    .map(([kind, cents]) => ({ kind, cents }))
    .sort((a, b) => b.cents - a.cents);

  const oldest = entries[entries.length - 1]?.spent_on;
  const spanDays = oldest ? Math.max(daysBetween(oldest, today), 1) : 0;
  const spanMonths = months ?? Math.max(1, spanDays / 30.44);
  const perMonthCents =
    entries.length > 0 && spanDays >= 28 ? Math.round(totalCents / spanMonths) : null;

  // Distance: between the lowest and highest odometer readings in the period.
  const readings = entries.filter((c) => c.odometer_km != null).map((c) => c.odometer_km!);
  const distance = readings.length >= 2 ? Math.max(...readings) - Math.min(...readings) : 0;
  const perKmCents = distance >= 100 ? totalCents / distance : null;

  // Consumption: full-tank method; the first fill-up's litres are before the measured stretch.
  const consumption = (key: 'litres' | 'kwh') => {
    const fills = entries
      .filter((c) => c[key] != null && c.odometer_km != null)
      .sort((a, b) => a.odometer_km! - b.odometer_km!);
    if (fills.length < 2) return null;
    const km = fills[fills.length - 1]!.odometer_km! - fills[0]!.odometer_km!;
    if (km < 100) return null;
    const used = fills.slice(1).reduce((s, c) => s + (c[key] ?? 0), 0);
    return (used / km) * 100;
  };

  return {
    totalCents,
    count: entries.length,
    byKind,
    perMonthCents,
    perKmCents,
    litresPer100: consumption('litres'),
    kwhPer100: consumption('kwh'),
    entries: entries as CarCost[],
  };
}
