/** Test data written through the app's own repos, so tests start from realistic local state. */
import { getDb } from '@/db/client';
import { newId } from '@/db/ids';
import { locations, outbox, stockEvents, stockItems } from '@/db/schema';
import { createItem, type NewItemInput } from '@/features/inventory/repo';

export const TEST_USER = '00000000-0000-4000-8000-000000000001';

export function addPlace(room: string, cabinet: string | null = null, shelf: string | null = null) {
  const id = newId();
  getDb()
    .insert(locations)
    .values({ id, user_id: TEST_USER, room, cabinet, shelf, sort_order: 0, kind: 'kitchen' })
    .run();
  return id;
}

export function addItem(input: Partial<NewItemInput> & { name: string }) {
  return createItem({
    brand: null,
    category: 'food',
    packSize: null,
    barcode: null,
    locationId: null,
    unopened: 1,
    openFraction: 0,
    min: null,
    important: false,
    needsReview: false,
    ...input,
  });
}

export const db = {
  item: (id: string) =>
    getDb()
      .select()
      .from(stockItems)
      .all()
      .find((i) => i.id === id)!,
  items: () => getDb().select().from(stockItems).all(),
  events: () => getDb().select().from(stockEvents).all(),
  outbox: () => getDb().select().from(outbox).all(),
};
