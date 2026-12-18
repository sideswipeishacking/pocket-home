/**
 * Inventory reads and writes. Quantities only ever change through stock events (the ledger the
 * server replays with its trigger), so the local copy and the server agree without sending
 * absolute counts.
 */
import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { newId, nowIso } from '@/db/ids';
import { commit, type Change } from '@/db/mutate';
import {
  locations,
  products,
  stockEvents,
  stockItems,
  type Location,
  type Product,
  type StockItem,
} from '@/db/schema';
import { currentUserId } from '@/lib/user';
import { spriteFieldsFor } from '@/sprites/product-sprite';

import { applyDelta, deltasFor, totalState, type StockAction } from './stock-state';

export type ItemRow = { item: StockItem; product: Product; location: Location | null };

export function queryItems(): ItemRow[] {
  return getDb()
    .select({ item: stockItems, product: products, location: locations })
    .from(stockItems)
    .innerJoin(products, eq(products.id, stockItems.product_id))
    .leftJoin(locations, eq(locations.id, stockItems.location_id))
    .orderBy(asc(products.name))
    .all();
}

export function queryItem(itemId: string): ItemRow | null {
  return (
    getDb()
      .select({ item: stockItems, product: products, location: locations })
      .from(stockItems)
      .innerJoin(products, eq(products.id, stockItems.product_id))
      .leftJoin(locations, eq(locations.id, stockItems.location_id))
      .where(eq(stockItems.id, itemId))
      .get() ?? null
  );
}

export function queryLocations(): Location[] {
  return getDb()
    .select()
    .from(locations)
    .orderBy(asc(locations.sort_order), asc(locations.room))
    .all();
}

export function queryProducts(): Product[] {
  return getDb().select().from(products).orderBy(asc(products.name)).all();
}

export function queryEvents(itemIds: string[]) {
  if (itemIds.length === 0) return [];
  return getDb()
    .select()
    .from(stockEvents)
    .orderBy(desc(stockEvents.occurred_at))
    .all()
    .filter((e) => itemIds.includes(e.stock_item_id));
}

/** "Kitchen › Pantry › Shelf 2" */
export function breadcrumb(
  location: Pick<Location, 'room' | 'cabinet' | 'shelf'> | null,
): string[] {
  if (!location) return ['No place yet'];
  return [location.room, location.cabinet, location.shelf].filter((p): p is string => !!p);
}

export type RoomSummary = {
  room: Location;
  cabinets: Location[];
  itemCount: number;
  lowCount: number;
  outCount: number;
  uncounted: number;
};

export function summariseRooms(all: Location[], items: ItemRow[]): RoomSummary[] {
  const rooms = all.filter((l) => !l.cabinet && !l.shelf);
  return rooms.map((room) => {
    const inRoom = items.filter((r) => r.location?.room === room.room);
    return {
      room,
      cabinets: all.filter((l) => l.room === room.room && l.cabinet && !l.shelf),
      itemCount: inRoom.length,
      lowCount: inRoom.filter((r) => r.item.state === 'low').length,
      outCount: inRoom.filter((r) => r.item.state === 'out').length,
      uncounted: inRoom.filter((r) => r.item.state === 'unknown').length,
    };
  });
}

/** Product totals across locations (alerts and lists work per product). */
export function productTotals(items: ItemRow[]) {
  const byProduct = new Map<string, { product: Product; rows: ItemRow[] }>();
  for (const row of items) {
    const entry = byProduct.get(row.product.id) ?? { product: row.product, rows: [] };
    entry.rows.push(row);
    byProduct.set(row.product.id, entry);
  }
  return [...byProduct.values()].map(({ product, rows }) => ({
    product,
    rows,
    ...totalState(
      rows.map((r) => r.item),
      product.min_unopened,
    ),
  }));
}

// ---------------------------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------------------------

/** Event + the matching local quantity change, as one set of changes. */
export function eventChanges(
  item: StockItem,
  min: number | null,
  deltaUnopened: number,
  deltaOpen: number,
  reason: StockAction | string,
  clientId: string = newId(),
): Change[] {
  const next = applyDelta(
    item,
    deltaUnopened,
    deltaOpen,
    min,
    reason === 'stocktake' || reason === 'correction',
  );
  const id = newId();
  const at = nowIso();
  return [
    {
      entity: 'stock_events',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        stock_item_id: item.id,
        delta_unopened: deltaUnopened,
        delta_open: deltaOpen,
        reason,
        occurred_at: at,
        client_id: clientId,
      },
    },
    {
      entity: 'stock_items',
      op: 'local',
      key: { id: item.id },
      values: { ...next, updated_at: at },
    },
  ];
}

export type NewItemInput = {
  name: string;
  brand: string | null;
  category: string;
  packSize: string | null;
  barcode: string | null;
  locationId: string | null;
  /** null = not counted yet (stays "unknown"). */
  unopened: number | null;
  openFraction: number;
  min: number | null;
  important: boolean;
  needsReview: boolean;
  labelImagePath?: string | null;
  /** Add to this product instead of creating a new one. */
  productId?: string;
  /** Pack details (nutrition, full name, photos, …) for a new product. */
  details?: Partial<
    Omit<Product, 'id' | 'user_id' | 'name' | 'brand' | 'category' | 'pack_size' | 'barcode'>
  >;
};

/** Create (or reuse) the product and its stock at a location; counts go in as a stocktake event. */
export function createItem(input: NewItemInput): { productId: string; itemId: string } {
  const db = getDb();
  const userId = currentUserId();
  const changes: Change[] = [];
  let productId = input.productId;
  let min = input.min;
  if (!productId) {
    productId = newId();
    changes.push({
      entity: 'products',
      op: 'put',
      row: {
        id: productId,
        user_id: userId,
        name: input.name.trim(),
        brand: input.brand?.trim() || null,
        category: input.category,
        pack_size: input.packSize?.trim() || null,
        barcode: input.barcode?.trim() || null,
        ...spriteFieldsFor(input.name, input.brand, input.category),
        is_important: input.important,
        min_unopened: input.min,
        min_unit: null,
        created_at: nowIso(),
        needs_review: input.needsReview,
        label_image_path: input.labelImagePath ?? null,
        unit: null,
        ...input.details,
      },
    });
  } else {
    min = db.select().from(products).where(eq(products.id, productId)).get()?.min_unopened ?? null;
  }

  const existing = db
    .select()
    .from(stockItems)
    .where(
      and(
        eq(stockItems.product_id, productId),
        input.locationId
          ? eq(stockItems.location_id, input.locationId)
          : isNull(stockItems.location_id),
      ),
    )
    .get();

  let item: StockItem;
  if (existing) {
    item = existing;
  } else {
    item = {
      id: newId(),
      user_id: userId,
      product_id: productId,
      location_id: input.locationId,
      unopened: 0,
      open_fraction: 0,
      state: 'unknown',
      updated_at: nowIso(),
    };
    changes.push({ entity: 'stock_items', op: 'put', row: item });
  }
  if (input.unopened !== null) {
    changes.push(
      ...eventChanges(
        item,
        min,
        input.unopened,
        input.openFraction,
        existing ? 'purchase' : 'stocktake',
      ),
    );
  }
  commit(changes);
  return { productId, itemId: item.id };
}

export function recordAction(itemId: string, action: 'used' | 'opened'): boolean {
  const row = queryItem(itemId);
  if (!row) return false;
  const deltas = deltasFor(action, row.item);
  if (!deltas) return false;
  commit(
    eventChanges(
      row.item,
      row.product.min_unopened,
      deltas.delta_unopened,
      deltas.delta_open,
      action,
    ),
  );
  return true;
}

export function setOpenFraction(itemId: string, fraction: number): void {
  const row = queryItem(itemId);
  if (!row) return;
  const delta = Math.round((fraction - row.item.open_fraction) * 1000) / 1000;
  if (delta === 0) return;
  commit(eventChanges(row.item, row.product.min_unopened, 0, delta, 'adjust_open'));
}

/** Set exact counts after a recount. Recorded as a correction (not used for forecasts). */
export function correctStock(itemId: string, unopened: number, openFraction: number): void {
  const row = queryItem(itemId);
  if (!row) return;
  const dU = Math.round((unopened - row.item.unopened) * 1000) / 1000;
  const dO = Math.round((openFraction - row.item.open_fraction) * 1000) / 1000;
  if (dU === 0 && dO === 0 && row.item.state !== 'unknown') return;
  commit(
    eventChanges(
      row.item,
      row.product.min_unopened,
      dU,
      dO,
      row.item.state === 'unknown' ? 'stocktake' : 'correction',
    ),
  );
}

/** Move all of an item to another place. If the product is already there, the two are merged. */
export function moveItem(itemId: string, locationId: string): void {
  const db = getDb();
  const row = queryItem(itemId);
  if (!row || row.item.location_id === locationId) return;
  const target = db
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.product_id, row.product.id), eq(stockItems.location_id, locationId)))
    .get();
  if (!target) {
    commit([
      {
        entity: 'stock_items',
        op: 'patch',
        key: { id: itemId },
        values: { location_id: locationId },
      },
    ]);
    return;
  }
  commit([
    ...eventChanges(
      target,
      row.product.min_unopened,
      row.item.unopened,
      row.item.open_fraction,
      'move_in',
    ),
    { entity: 'stock_items', op: 'delete', key: { id: itemId } },
  ]);
}

export function updateProduct(
  productId: string,
  values: Partial<Omit<Product, 'id' | 'user_id'>>,
): void {
  commit([{ entity: 'products', op: 'patch', key: { id: productId }, values }]);
  // A new minimum changes the state of counted stock right away (the server trigger does the same).
  if ('min_unopened' in values) {
    const min = values.min_unopened ?? null;
    const rows = getDb()
      .select()
      .from(stockItems)
      .where(eq(stockItems.product_id, productId))
      .all();
    const local: Change[] = rows
      .filter((r) => r.state !== 'unknown')
      .map((r) => ({
        entity: 'stock_items' as const,
        op: 'local' as const,
        key: { id: r.id },
        values: { state: applyDelta({ ...r, state: 'in_stock' }, 0, 0, min).state },
      }));
    commit(local);
  }
}

export function deleteItem(itemId: string): void {
  commit([{ entity: 'stock_items', op: 'delete', key: { id: itemId } }]);
}

export function deleteProduct(productId: string): void {
  const rows = getDb().select().from(stockItems).where(eq(stockItems.product_id, productId)).all();
  commit([
    ...rows.map((r) => ({
      entity: 'stock_items' as const,
      op: 'delete' as const,
      key: { id: r.id },
    })),
    { entity: 'products', op: 'delete', key: { id: productId } },
  ]);
}

export function findByBarcode(code: string): Product | null {
  return getDb().select().from(products).where(eq(products.barcode, code)).get() ?? null;
}

// Restocking (scan what you bought) ------------------------------------------------------------

/** Where a product's stock is kept: the place holding the most of it, or null for none yet. */
export function usualItem(productId: string): StockItem | null {
  const rows = getDb().select().from(stockItems).where(eq(stockItems.product_id, productId)).all();
  return (
    rows
      .slice()
      .sort(
        (a, b) =>
          b.unopened + b.open_fraction - (a.unopened + a.open_fraction) ||
          b.updated_at.localeCompare(a.updated_at),
      )[0] ?? null
  );
}

/** Room kinds that suit a category, best first: where a new product most likely goes. */
const PLACE_FOR: Record<string, readonly string[]> = {
  dairy: ['fridge', 'kitchen', 'pantry'],
  frozen: ['freezer', 'fridge', 'kitchen'],
  produce: ['kitchen', 'pantry', 'fridge'],
  food: ['pantry', 'kitchen', 'storage'],
  drinks: ['pantry', 'kitchen', 'storage'],
  cleaning: ['cleaning', 'utility', 'kitchen', 'bathroom'],
  household: ['utility', 'storage', 'cleaning', 'hallway'],
  personal: ['bathroom', 'toilet', 'bedroom'],
};

/** The best existing place for a new product of this category (null when there are none). */
export function suggestLocation(category: string): Location | null {
  const all = queryLocations();
  const kinds = PLACE_FOR[category] ?? [];
  for (const kind of kinds) {
    const match =
      all.find((l) => l.kind === kind && !l.cabinet) ?? all.find((l) => l.kind === kind);
    if (match) return match;
  }
  return all[0] ?? null;
}

export type RestockResult = { itemId: string; locationId: string | null; undo: () => void };

/**
 * Bought more: add whole packs to the product's stock at `locationId` (default: where most of it
 * already is), recorded as a purchase event. Returns an undo for the toast.
 */
export function restockProduct(
  productId: string,
  packs: number,
  locationId?: string | null,
): RestockResult | null {
  if (!(packs > 0)) return null;
  const db = getDb();
  const product = db.select().from(products).where(eq(products.id, productId)).get();
  if (!product) return null;
  let item =
    locationId === undefined
      ? usualItem(productId)
      : (db
          .select()
          .from(stockItems)
          .where(
            and(
              eq(stockItems.product_id, productId),
              locationId ? eq(stockItems.location_id, locationId) : isNull(stockItems.location_id),
            ),
          )
          .get() ?? null);
  const changes: Change[] = [];
  if (!item) {
    item = {
      id: newId(),
      user_id: currentUserId(),
      product_id: productId,
      location_id: locationId ?? null,
      unopened: 0,
      open_fraction: 0,
      state: 'unknown',
      updated_at: nowIso(),
    };
    changes.push({ entity: 'stock_items', op: 'put', row: item });
  }
  changes.push(...eventChanges(item, product.min_unopened, packs, 0, 'purchase'));
  commit(changes);
  const itemId = item.id;
  return {
    itemId,
    locationId: item.location_id,
    undo: () => {
      const now = db.select().from(stockItems).where(eq(stockItems.id, itemId)).get();
      if (now) commit(eventChanges(now, product.min_unopened, -packs, 0, 'undo_purchase'));
    },
  };
}

// Locations ------------------------------------------------------------------------------------

export function addLocation(
  room: string,
  cabinet: string | null,
  shelf: string | null,
  kind: string | null,
): string {
  const id = newId();
  const all = queryLocations();
  const sort = Math.max(0, ...all.map((l) => l.sort_order)) + 1;
  commit([
    {
      entity: 'locations',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        room: room.trim(),
        cabinet: cabinet?.trim() || null,
        shelf: shelf?.trim() || null,
        sort_order: sort,
        kind,
      },
    },
  ]);
  return id;
}

export function renameLocation(location: Location, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  const all = queryLocations();
  const changes: Change[] = [];
  if (!location.cabinet) {
    // Renaming a room renames it on every cabinet and shelf inside it.
    for (const l of all.filter((l) => l.room === location.room)) {
      changes.push({
        entity: 'locations',
        op: 'patch',
        key: { id: l.id },
        values: { room: trimmed },
      });
    }
  } else if (!location.shelf) {
    for (const l of all.filter((l) => l.room === location.room && l.cabinet === location.cabinet)) {
      changes.push({
        entity: 'locations',
        op: 'patch',
        key: { id: l.id },
        values: { cabinet: trimmed },
      });
    }
  } else {
    changes.push({
      entity: 'locations',
      op: 'patch',
      key: { id: location.id },
      values: { shelf: trimmed },
    });
  }
  commit(changes);
}

/** Only empty places can be removed, so stock never silently loses its location. */
export function deleteLocation(location: Location): 'deleted' | 'not_empty' {
  const all = queryLocations();
  const inside = all.filter(
    (l) =>
      l.room === location.room &&
      (!location.cabinet || l.cabinet === location.cabinet) &&
      (!location.shelf || l.shelf === location.shelf),
  );
  const ids = new Set(inside.map((l) => l.id));
  const used = getDb()
    .select()
    .from(stockItems)
    .all()
    .some((i) => i.location_id && ids.has(i.location_id));
  if (used) return 'not_empty';
  commit(
    inside.map((l) => ({ entity: 'locations' as const, op: 'delete' as const, key: { id: l.id } })),
  );
  return 'deleted';
}
