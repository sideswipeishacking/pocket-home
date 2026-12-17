/**
 * Using part of what you have. Stock is counted as unopened packs plus the fraction left of one
 * open pack, so "used 200 g of a 500 g pack" is 0.4 of a pack: taken from the open pack first,
 * then a new pack is opened. The result is a pair of deltas for one stock event.
 */
import type { NetUnit, Product } from '@/db/schema';

import { parsePackSize, tidy } from './units';

export type UseUnit = NetUnit | 'pack';

export type UseDeltas = {
  delta_unopened: number;
  delta_open: number;
  /** Packs asked for but not in stock (the use is still logged; stock just reaches zero). */
  shortfall: number;
};

/** Deltas for using `packs` (fractional) from an item with this stock. */
export function deltasForUse(
  current: { unopened: number; open_fraction: number },
  packs: number,
): UseDeltas {
  let need = tidy(Math.max(0, packs));
  let unopened = current.unopened;
  let open = current.open_fraction;
  const takeFromOpen = Math.min(open, need);
  open = tidy(open - takeFromOpen);
  need = tidy(need - takeFromOpen);
  while (need > 0 && unopened >= 1) {
    unopened -= 1;
    if (need >= 1) {
      need = tidy(need - 1);
      open = 0;
    } else {
      open = tidy(1 - need);
      need = 0;
    }
  }
  return {
    delta_unopened: tidy(unopened - current.unopened),
    delta_open: tidy(open - current.open_fraction),
    shortfall: need,
  };
}

/** The product's net quantity per pack, from net_quantity or else its printed pack size. */
export function netQuantity(
  product: Pick<Product, 'net_quantity' | 'net_unit' | 'pack_size'>,
): { quantity: number; unit: NetUnit } | null {
  if (product.net_quantity && product.net_unit)
    return { quantity: product.net_quantity, unit: product.net_unit };
  const parsed = parsePackSize(product.pack_size);
  return parsed ? { quantity: parsed.quantity, unit: parsed.unit } : null;
}

/**
 * An amount in packs (for stock) and in grams/millilitres (for nutrition; null when unknown).
 * Grams and millilitres are treated alike for nutrition per 100 (as packs declare it).
 */
export function resolveAmount(
  product: Pick<Product, 'net_quantity' | 'net_unit' | 'pack_size'>,
  amount: number,
  unit: UseUnit,
): { packs: number | null; grams: number | null } {
  const net = netQuantity(product);
  if (unit === 'pack') {
    const grams = net && net.unit !== 'pcs' ? tidy(amount * net.quantity) : null;
    return { packs: amount, grams };
  }
  if (!net) return { packs: null, grams: unit === 'pcs' ? null : amount };
  if (net.unit === unit) {
    return { packs: tidy(amount / net.quantity), grams: unit === 'pcs' ? null : amount };
  }
  // g vs ml: close enough for counting packs; nutrition stays per 100 of either.
  if (unit !== 'pcs' && net.unit !== 'pcs') {
    return { packs: tidy(amount / net.quantity), grams: amount };
  }
  return { packs: null, grams: unit === 'pcs' ? null : amount };
}
