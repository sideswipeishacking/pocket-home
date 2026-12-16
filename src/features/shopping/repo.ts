/** Shopping lists and trips. Adding to a list never touches stock; only a confirmed receipt does. */
import { asc, desc, eq, isNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { newId, nowIso } from '@/db/ids';
import { commit, type Change } from '@/db/mutate';
import {
  products,
  receiptLines,
  receipts,
  shoppingListItems,
  shoppingLists,
  stockAlerts,
  type ListItemState,
  type Product,
  type ShoppingList,
  type ShoppingListItem,
} from '@/db/schema';
import { currentUserId } from '@/lib/user';

/** Names only, for grouping and filtering. The app talks to no retailer. */
export const RETAILERS = ['Hofer', 'Spar', 'Billa', 'Lidl', 'Penny', 'dm', 'BIPA'] as const;

export type ListRow = { item: ShoppingListItem; product: Product | null };

export function queryLists(): ShoppingList[] {
  return getDb().select().from(shoppingLists).orderBy(desc(shoppingLists.created_at)).all();
}

export function queryList(id: string): ShoppingList | null {
  return getDb().select().from(shoppingLists).where(eq(shoppingLists.id, id)).get() ?? null;
}

export function queryListItems(listId: string): ListRow[] {
  return getDb()
    .select({ item: shoppingListItems, product: products })
    .from(shoppingListItems)
    .leftJoin(products, eq(products.id, shoppingListItems.product_id))
    .where(eq(shoppingListItems.list_id, listId))
    .orderBy(asc(shoppingListItems.sort_order))
    .all();
}

export function itemName(row: ListRow): string {
  return row.product
    ? row.item.exact_brand && row.product.brand
      ? `${row.product.brand} ${row.product.name}`
      : row.product.name
    : (row.item.free_text ?? '');
}

/** Estimated total of what is planned or picked (user-entered prices only). */
export function estimate(rows: ListRow[]): { cents: number; priced: number; unpriced: number } {
  let cents = 0;
  let priced = 0;
  let unpriced = 0;
  for (const { item } of rows) {
    if (item.state === 'skipped') continue;
    const price = item.actual_price_cents ?? item.est_price_cents;
    if (price === null) unpriced += 1;
    else {
      priced += 1;
      cents += Math.round(price * item.quantity);
    }
  }
  return { cents, priced, unpriced };
}

/** The last price paid for a product, from the user's own confirmed receipts. */
export function lastPaid(productId: string): { cents: number; date: string | null } | null {
  const rows = getDb()
    .select({ line: receiptLines, receipt: receipts })
    .from(receiptLines)
    .innerJoin(receipts, eq(receipts.id, receiptLines.receipt_id))
    .where(eq(receiptLines.product_id, productId))
    .orderBy(desc(receipts.purchased_at))
    .all()
    .filter((r) => r.receipt.parse_state === 'confirmed' && r.line.unit_price_cents !== null);
  const latest = rows[0];
  return latest
    ? { cents: latest.line.unit_price_cents!, date: latest.receipt.purchased_at }
    : null;
}

export function createList(
  title: string,
  retailer: string | null,
  budgetCents: number | null,
): string {
  const id = newId();
  commit([
    {
      entity: 'shopping_lists',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        title: title.trim() || 'Shopping',
        retailer,
        budget_cents: budgetCents,
        state: 'open',
        created_at: nowIso(),
        finished_at: null,
      },
    },
  ]);
  return id;
}

export function updateList(
  id: string,
  values: Partial<Pick<ShoppingList, 'title' | 'retailer' | 'budget_cents' | 'state'>>,
) {
  commit([{ entity: 'shopping_lists', op: 'patch', key: { id }, values }]);
}

export function deleteList(id: string) {
  const items = queryListItems(id);
  commit([
    ...items.map((r) => ({
      entity: 'shopping_list_items' as const,
      op: 'delete' as const,
      key: { id: r.item.id },
    })),
    { entity: 'shopping_lists', op: 'delete', key: { id } },
  ]);
}

export type NewListItem = {
  productId?: string | null;
  freeText?: string | null;
  quantity?: number;
  exactBrand?: boolean;
  estPriceCents?: number | null;
};

export function addListItems(listId: string, entries: NewListItem[]): void {
  const existing = queryListItems(listId);
  let sort = Math.max(0, ...existing.map((r) => r.item.sort_order));
  const changes: Change[] = entries.map((e) => {
    sort += 10;
    const remembered = e.productId ? lastPaid(e.productId) : null;
    return {
      entity: 'shopping_list_items',
      op: 'put',
      row: {
        id: newId(),
        user_id: currentUserId(),
        list_id: listId,
        product_id: e.productId ?? null,
        free_text: e.productId ? null : (e.freeText?.trim() ?? ''),
        quantity: e.quantity ?? 1,
        unit: null,
        exact_brand: e.exactBrand ?? false,
        state: 'planned',
        est_price_cents: e.estPriceCents ?? remembered?.cents ?? null,
        actual_price_cents: null,
        sort_order: sort,
        substitute_text: null,
      },
    };
  });
  commit(changes);
}

/** Products with an open stock alert that aren't on this list yet. */
export function suggestionsFor(listId: string): Product[] {
  const onList = new Set(
    queryListItems(listId)
      .map((r) => r.item.product_id)
      .filter(Boolean),
  );
  const alerted = new Set(
    getDb()
      .select()
      .from(stockAlerts)
      .where(isNull(stockAlerts.resolved_at))
      .all()
      .map((a) => a.product_id),
  );
  return getDb()
    .select()
    .from(products)
    .orderBy(asc(products.name))
    .all()
    .filter((p) => alerted.has(p.id) && !onList.has(p.id));
}

export function setItemState(
  id: string,
  state: ListItemState,
  extra: Partial<ShoppingListItem> = {},
) {
  commit([
    { entity: 'shopping_list_items', op: 'patch', key: { id }, values: { state, ...extra } },
  ]);
}

export function updateListItem(
  id: string,
  values: Partial<
    Pick<
      ShoppingListItem,
      | 'quantity'
      | 'exact_brand'
      | 'est_price_cents'
      | 'actual_price_cents'
      | 'free_text'
      | 'substitute_text'
    >
  >,
) {
  commit([{ entity: 'shopping_list_items', op: 'patch', key: { id }, values }]);
}

export function deleteListItem(id: string) {
  commit([{ entity: 'shopping_list_items', op: 'delete', key: { id } }]);
}

/** The open list to add to from elsewhere (item detail, notification action). Made if none. */
export function defaultListId(): string {
  const open = queryLists().find((l) => l.state !== 'done');
  return open?.id ?? createList('Shopping', null, null);
}

export function addProductToDefaultList(productId: string): { listId: string; added: boolean } {
  const listId = defaultListId();
  const already = queryListItems(listId).some(
    (r) => r.item.product_id === productId && r.item.state !== 'purchased',
  );
  if (!already) addListItems(listId, [{ productId }]);
  return { listId, added: !already };
}

/** Finish a trip: the list is done and a receipt is started for it. */
export function finishTrip(listId: string): string {
  const receiptId = newId();
  const list = queryList(listId);
  commit([
    {
      entity: 'shopping_lists',
      op: 'patch',
      key: { id: listId },
      values: { state: 'done', finished_at: nowIso() },
    },
    {
      entity: 'receipts',
      op: 'put',
      row: {
        id: receiptId,
        user_id: currentUserId(),
        retailer: list?.retailer ?? null,
        purchased_at: nowIso(),
        total_cents: null,
        deposit_cents: 0,
        discount_cents: 0,
        image_path: null,
        parse_state: 'pending',
        confirmed_at: null,
        list_id: listId,
        raw_text: null,
        created_at: nowIso(),
      },
    },
  ]);
  return receiptId;
}
