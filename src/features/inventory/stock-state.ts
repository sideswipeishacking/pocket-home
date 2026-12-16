/**
 * Stock state rule, shared with the database (public.compute_stock_state and the
 * stock_items_set_state trigger). Keep both in step; stock-state.test.ts lists the cases.
 */
import type { StockState } from '@/db/schema';

export function computeStockState(
  unopened: number,
  openFraction: number,
  min: number | null,
): StockState {
  if (unopened <= 0 && openFraction <= 0) return 'out';
  if (min !== null && unopened < min) return 'low';
  return 'in_stock';
}

export type Quantities = { unopened: number; open_fraction: number; state: StockState };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Avoid 0.30000000000000004 drifting into stored quantities. */
const tidy = (n: number) => Math.round(n * 1000) / 1000;

/** What the stock_events trigger does to a stock item, done locally for offline use. */
export function applyDelta(
  current: Quantities,
  deltaUnopened: number,
  deltaOpen: number,
  min: number | null,
  /** A stocktake or correction: it counts even when it finds nothing (unknown → out). */
  counted = false,
): Quantities {
  const unopened = tidy(Math.max(0, current.unopened + deltaUnopened));
  const open_fraction = tidy(clamp01(current.open_fraction + deltaOpen));
  if (
    !counted &&
    current.state === 'unknown' &&
    unopened === current.unopened &&
    open_fraction === current.open_fraction
  ) {
    return current;
  }
  return { unopened, open_fraction, state: computeStockState(unopened, open_fraction, min) };
}

export type StockAction =
  'used' | 'opened' | 'adjust_open' | 'correction' | 'purchase' | 'stocktake';

/** Deltas for the item-detail actions. Returns null when the action can't apply. */
export function deltasFor(
  action: 'used' | 'opened',
  current: Pick<Quantities, 'unopened' | 'open_fraction'>,
): { delta_unopened: number; delta_open: number } | null {
  if (action === 'used') {
    // Finish the open pack if there is one, otherwise a whole unopened pack was used.
    if (current.open_fraction > 0) return { delta_unopened: 0, delta_open: -current.open_fraction };
    if (current.unopened > 0) return { delta_unopened: -1, delta_open: 0 };
    return null;
  }
  // Opened a new pack: one fewer unopened, a full open pack (any previous open pack is finished).
  if (current.unopened < 1) return null;
  return { delta_unopened: -1, delta_open: 1 - current.open_fraction };
}

/** Product-level state across all its locations. */
export function totalState(
  items: Pick<Quantities, 'unopened' | 'open_fraction' | 'state'>[],
  min: number | null,
): { unopened: number; open: number; state: StockState } {
  const counted = items.filter((i) => i.state !== 'unknown');
  const unopened = tidy(counted.reduce((sum, i) => sum + i.unopened, 0));
  const open = tidy(counted.reduce((sum, i) => sum + i.open_fraction, 0));
  if (counted.length === 0) return { unopened, open, state: 'unknown' };
  return { unopened, open, state: computeStockState(unopened, open, min) };
}

export const stockStateLabel: Record<StockState, string> = {
  in_stock: 'In stock',
  low: 'Low',
  out: 'Out',
  unknown: 'Not counted',
};

/** "2 unopened + ½ open" style quantity text. */
export function quantityText(unopened: number, open: number): string {
  const parts: string[] = [];
  parts.push(`${formatAmount(unopened)} unopened`);
  if (open > 0) parts.push(`${fractionText(open)} open`);
  return parts.join(' + ');
}

export function formatAmount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

export function fractionText(f: number): string {
  if (f >= 1) return formatAmount(f);
  const quarters: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
  return quarters[String(Math.round(f * 4) / 4)] ?? `${Math.round(f * 100)}%`;
}
