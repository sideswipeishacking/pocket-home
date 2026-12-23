/**
 * The inventory items a task uses. Each task lists products with an amount; the app shows what is
 * at home, takes the amounts out when the task is ticked off (given back when it is unticked),
 * puts what is missing on the shopping list, and names it in the reminders before the task.
 */
import { eq, inArray } from 'drizzle-orm';

import { getDb } from '@/db/client';
import type { Change } from '@/db/mutate';
import {
  products,
  stockItems,
  type ChoreSupply,
  type Product,
  type StockItem,
  type SupplyUnit,
  type SupplyUse,
} from '@/db/schema';
import { deltasForUse, netQuantity, resolveAmount } from '@/features/food/use-math';
import { eventChanges } from '@/features/inventory/repo';
import { formatAmount } from '@/features/inventory/stock-state';
import { addProductToDefaultList } from '@/features/shopping/repo';

export const MAX_SUPPLIES = 30;

export type SupplyState = 'enough' | 'short' | 'unknown';

export type SupplyStatus = {
  supply: ChoreSupply;
  product: Product | null;
  /** The amount in packs; null when it can't be converted (no pack size known). */
  needPacks: number | null;
  /** Packs at home across every place it is kept (counted stock only). */
  havePacks: number;
  /** unknown: never counted, or the amount can't be compared. */
  state: SupplyState;
};

type Stock = Pick<StockItem, 'unopened' | 'open_fraction' | 'state'>;

const tidy = (n: number) => Math.round(n * 1000) / 1000;

/** Pure: what is at home compared with what the task needs. */
export function compareStock(
  needPacks: number | null,
  rows: readonly Stock[],
): { havePacks: number; state: SupplyState } {
  const counted = rows.filter((r) => r.state !== 'unknown');
  const havePacks = tidy(counted.reduce((sum, r) => sum + r.unopened + r.open_fraction, 0));
  if (needPacks === null) return { havePacks, state: 'unknown' };
  if (rows.length > 0 && counted.length === 0) return { havePacks, state: 'unknown' };
  return { havePacks, state: havePacks + 1e-9 >= needPacks ? 'enough' : 'short' };
}

/**
 * Pure: which stock items to take `packs` from: open packs first, then the place with the most.
 * Returns the per-item changes and what could not be found.
 */
export function planTake(
  rows: readonly (Stock & { id: string })[],
  packs: number,
): { uses: SupplyUse[]; shortfall: number } {
  const order = rows
    .filter((r) => r.unopened + r.open_fraction > 0)
    .slice()
    .sort(
      (a, b) =>
        Number(b.open_fraction > 0) - Number(a.open_fraction > 0) ||
        b.unopened + b.open_fraction - (a.unopened + a.open_fraction),
    );
  const uses: SupplyUse[] = [];
  let need = tidy(packs);
  for (const row of order) {
    if (need <= 0) break;
    const d = deltasForUse(row, need);
    if (d.delta_unopened !== 0 || d.delta_open !== 0) {
      uses.push({
        stock_item_id: row.id,
        delta_unopened: d.delta_unopened,
        delta_open: d.delta_open,
      });
    }
    need = d.shortfall;
  }
  return { uses, shortfall: tidy(Math.max(0, need)) };
}

/** Units a product can be counted in for a task: packs, plus its net unit when known. */
export function unitsFor(
  product: Pick<Product, 'net_quantity' | 'net_unit' | 'pack_size'>,
): SupplyUnit[] {
  const net = netQuantity(product);
  return net ? ['pack', net.unit] : ['pack'];
}

const UNIT_WORD: Record<SupplyUnit, string> = { pack: 'pack', g: 'g', ml: 'ml', pcs: 'pcs' };

/** "1 pack", "2 packs", "½ pack", "200 g", "3 pcs". */
export function amountText(amount: number, unit: SupplyUnit): string {
  if (unit === 'pack') {
    const n = formatAmount(amount);
    return `${n} ${amount > 1 ? 'packs' : 'pack'}`;
  }
  return `${formatAmount(amount)} ${UNIT_WORD[unit]}`;
}

/** Each item a task needs, with what is at home. */
export function supplyStatus(supplies: readonly ChoreSupply[]): SupplyStatus[] {
  if (supplies.length === 0) return [];
  const db = getDb();
  const ids = [...new Set(supplies.map((s) => s.product_id))];
  const byId = new Map(
    db
      .select()
      .from(products)
      .where(inArray(products.id, ids))
      .all()
      .map((p) => [p.id, p]),
  );
  const rows = db.select().from(stockItems).where(inArray(stockItems.product_id, ids)).all();
  return supplies.map((supply) => {
    const product = byId.get(supply.product_id) ?? null;
    const needPacks = product ? resolveAmount(product, supply.amount, supply.unit).packs : null;
    const own = rows.filter((r) => r.product_id === supply.product_id);
    return { supply, product, needPacks, ...compareStock(product ? needPacks : null, own) };
  });
}

/** The items that are short (not "unknown": an uncounted item isn't reported missing). */
export function missingSupplies(statuses: readonly SupplyStatus[]): SupplyStatus[] {
  return statuses.filter((s) => s.state === 'short' && s.product);
}

/** "Sponges (have 0 of 1 pack), Glass cleaner" for notifications and the task. */
export function missingText(missing: readonly SupplyStatus[], limit = 4): string {
  const names = missing.slice(0, limit).map((s) => s.product?.name ?? 'Removed item');
  return `${names.join(', ')}${missing.length > limit ? ` and ${missing.length - limit} more` : ''}`;
}

/** Stock changes for ticking a task off, and the record of what was taken (for unticking). */
export function takeSupplies(supplies: readonly ChoreSupply[]): {
  changes: Change[];
  used: SupplyUse[];
} {
  const db = getDb();
  const changes: Change[] = [];
  const used: SupplyUse[] = [];
  // Several entries can share a product: take from the stock as it is after the earlier ones.
  const current = new Map<string, StockItem>();
  for (const supply of supplies) {
    const product = db.select().from(products).where(eq(products.id, supply.product_id)).get();
    if (!product) continue;
    const packs = resolveAmount(product, supply.amount, supply.unit).packs;
    if (!packs || packs <= 0) continue;
    const rows = db
      .select()
      .from(stockItems)
      .where(eq(stockItems.product_id, product.id))
      .all()
      .map((r) => current.get(r.id) ?? r);
    const { uses } = planTake(rows, packs);
    for (const use of uses) {
      const item = rows.find((r) => r.id === use.stock_item_id);
      if (!item) continue;
      changes.push(
        ...eventChanges(item, product.min_unopened, use.delta_unopened, use.delta_open, 'used'),
      );
      current.set(item.id, {
        ...item,
        unopened: tidy(item.unopened + use.delta_unopened),
        open_fraction: tidy(item.open_fraction + use.delta_open),
      });
      used.push(use);
    }
  }
  return { changes, used };
}

/** Stock changes that give back what ticking the task off took. */
export function returnSupplies(used: readonly SupplyUse[]): Change[] {
  const db = getDb();
  const changes: Change[] = [];
  for (const use of used) {
    const item = db.select().from(stockItems).where(eq(stockItems.id, use.stock_item_id)).get();
    if (!item) continue;
    const product = db.select().from(products).where(eq(products.id, item.product_id)).get();
    changes.push(
      ...eventChanges(
        item,
        product?.min_unopened ?? null,
        -use.delta_unopened,
        -use.delta_open,
        'undo_use',
      ),
    );
  }
  return changes;
}

/** Put every missing item on the shopping list. Returns how many were added (not already on it). */
export function addMissingToShopping(supplies: readonly ChoreSupply[]): number {
  let added = 0;
  for (const s of missingSupplies(supplyStatus(supplies))) {
    if (s.product && addProductToDefaultList(s.product.id).added) added += 1;
  }
  return added;
}
