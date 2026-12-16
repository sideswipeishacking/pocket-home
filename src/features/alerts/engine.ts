/**
 * Stock alerts fire on transitions only. Given a product's current situation and its open
 * alerts, decide what to open, escalate, quietly update or resolve. Re-alerting needs a new
 * shortage (the old alert resolved first) or a meaningful escalation (low → out).
 * Adding a product to a shopping list never changes stock, so it never resolves an alert.
 */
import type { AlertKind, StockState } from '@/db/schema';

export type AlertLevel = 'forecast' | 'low' | 'out';
const rank: Record<AlertLevel, number> = { forecast: 0, low: 1, out: 2 };

export type ProductSituation = {
  productId: string;
  name: string;
  isImportant: boolean;
  min: number | null;
  minUnit: string | null;
  unopened: number;
  open: number;
  state: StockState;
  /** Days left from the forecast, or null without an estimate. */
  daysLeft: number | null;
};

export type OpenAlert = { id: string; kind: AlertKind; level: string; message?: string };

export type AlertPrefs = {
  belowMinimum: boolean;
  important: boolean;
  forecast: boolean;
};

export type AlertDecision =
  | { type: 'open'; kind: AlertKind; level: AlertLevel; message: string; notify: boolean }
  | {
      type: 'escalate';
      id: string;
      kind: AlertKind;
      level: AlertLevel;
      message: string;
      notify: true;
    }
  | { type: 'update'; id: string; level: AlertLevel; message: string }
  | { type: 'resolve'; id: string };

function amount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

/** Every alert says why: the item, the recorded quantity and the threshold or date. */
export function explain(kind: AlertKind, level: AlertLevel, s: ProductSituation): string {
  const unit = s.minUnit ? ` ${s.minUnit}` : '';
  const recorded =
    s.open > 0
      ? `${amount(s.unopened)}${unit} unopened and an open pack recorded`
      : `${amount(s.unopened)}${unit} unopened recorded`;
  if (level === 'out')
    return `${s.name}: none left recorded${s.min !== null ? ` (your minimum is ${amount(s.min)}${unit})` : ''}.`;
  if (kind === 'below_minimum' || level === 'low') {
    return `${s.name}: ${recorded}, below your minimum of ${amount(s.min ?? 0)}${unit}.`;
  }
  const days = Math.max(0, Math.floor(s.daysLeft ?? 0));
  return `${s.name}: ${recorded}. Estimate: runs out in about ${days} ${days === 1 ? 'day' : 'days'} at your usual pace.`;
}

function wanted(kind: AlertKind, s: ProductSituation, prefs: AlertPrefs): AlertLevel | null {
  if (s.state === 'unknown') return null;
  const total = s.unopened + s.open;
  if (kind === 'below_minimum') {
    if (!prefs.belowMinimum || s.min === null) return null;
    if (total <= 0) return 'out';
    return s.unopened < s.min ? 'low' : null;
  }
  if (kind === 'important_low') {
    if (!prefs.important || !s.isImportant) return null;
    if (total <= 0) return 'out';
    if (s.state === 'low') return 'low';
    return s.daysLeft !== null && s.daysLeft <= 7 ? 'forecast' : null;
  }
  if (kind === 'forecast_7d') {
    if (!prefs.forecast || total <= 0) return null;
    return s.daysLeft !== null && s.daysLeft <= 7 ? 'forecast' : null;
  }
  return null;
}

export function decideAlerts(
  s: ProductSituation,
  open: OpenAlert[],
  prefs: AlertPrefs,
): AlertDecision[] {
  const decisions: AlertDecision[] = [];
  const kinds: AlertKind[] = ['below_minimum', 'important_low', 'forecast_7d'];
  for (const kind of kinds) {
    const level = wanted(kind, s, prefs);
    const existing = open.find((a) => a.kind === kind);
    if (!level) {
      if (existing) decisions.push({ type: 'resolve', id: existing.id });
      continue;
    }
    const message = explain(kind, level, s);
    // Forecasts go into the daily digest instead of their own notification.
    const notify = kind !== 'forecast_7d';
    if (!existing) {
      decisions.push({ type: 'open', kind, level, message, notify });
    } else if (existing.level !== level) {
      const before =
        (existing.level as AlertLevel) in rank ? rank[existing.level as AlertLevel] : -1;
      if (rank[level] > before && notify) {
        decisions.push({ type: 'escalate', id: existing.id, kind, level, message, notify: true });
      } else {
        decisions.push({ type: 'update', id: existing.id, level, message });
      }
    } else if (existing.message !== undefined && existing.message !== message) {
      // Same level, new numbers (an open pack finished, one more bought): keep the "why" current.
      decisions.push({ type: 'update', id: existing.id, level, message });
    }
  }
  // An important item that is below its minimum would otherwise ping twice for one shortage.
  const important = decisions.find(
    (d) => (d.type === 'open' || d.type === 'escalate') && d.kind === 'important_low',
  );
  const below = decisions.find(
    (d) => (d.type === 'open' || d.type === 'escalate') && d.kind === 'below_minimum',
  );
  if (important && below && 'notify' in below) {
    return decisions.map((d) => (d === below && d.type === 'open' ? { ...d, notify: false } : d));
  }
  return decisions;
}
