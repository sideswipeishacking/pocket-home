/**
 * Run-out forecast from the stock ledger. Always an estimate, and only given when there is
 * enough history: at least MIN_EVENTS consumption events across at least MIN_SPAN_DAYS.
 */
export const FORECAST_WINDOW_DAYS = 60;
export const MIN_EVENTS = 3;
export const MIN_SPAN_DAYS = 7;

const CONSUMPTION_REASONS = new Set(['used', 'opened', 'adjust_open']);

export type LedgerEvent = {
  delta_unopened: number;
  delta_open: number;
  reason: string;
  occurred_at: string;
};

export type Forecast =
  | { kind: 'estimate'; perDay: number; daysLeft: number; events: number; spanDays: number }
  | { kind: 'not_enough_history'; events: number; needed: number };

export function forecast(
  events: LedgerEvent[],
  onHand: number,
  now: Date,
  windowDays = FORECAST_WINDOW_DAYS,
): Forecast {
  const since = now.getTime() - windowDays * 86_400_000;
  const used = events
    .filter((e) => CONSUMPTION_REASONS.has(e.reason))
    .map((e) => ({
      at: Date.parse(e.occurred_at),
      amount: Math.max(0, -(e.delta_unopened + e.delta_open)),
    }))
    .filter((e) => e.at >= since && e.at <= now.getTime() && e.amount > 0);

  if (used.length < MIN_EVENTS)
    return { kind: 'not_enough_history', events: used.length, needed: MIN_EVENTS };
  const first = Math.min(...used.map((e) => e.at));
  const spanDays = Math.max(MIN_SPAN_DAYS, (now.getTime() - first) / 86_400_000);
  const total = used.reduce((sum, e) => sum + e.amount, 0);
  const perDay = total / spanDays;
  const daysLeft = perDay > 0 ? onHand / perDay : Number.POSITIVE_INFINITY;
  return {
    kind: 'estimate',
    perDay,
    daysLeft,
    events: used.length,
    spanDays: Math.round(spanDays),
  };
}

export function forecastText(f: Forecast): string {
  if (f.kind === 'not_enough_history') {
    return `No estimate yet: needs ${f.needed} recorded uses, has ${f.events}.`;
  }
  if (!Number.isFinite(f.daysLeft)) return 'Estimate: not running down.';
  const days = Math.max(0, Math.floor(f.daysLeft));
  const pace =
    f.perDay >= 1 ? `${f.perDay.toFixed(1)} a day` : `1 every ${Math.round(1 / f.perDay)} days`;
  return `Estimate: about ${days} ${days === 1 ? 'day' : 'days'} left at your pace (${pace}, from ${f.events} uses in ${f.spanDays} days).`;
}
