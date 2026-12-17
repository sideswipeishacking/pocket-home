/** Receipts: lines from the user's own text, matching, review, and one confirm that adds stock once. */
import { and, asc, desc, eq } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { newId, nowIso } from '@/db/ids';
import { commit, type Change } from '@/db/mutate';
import {
  products,
  receiptLines,
  receipts,
  shoppingListItems,
  stockItems,
  type Product,
  type Receipt,
  type ReceiptLine,
  type StockItem,
} from '@/db/schema';
import { eventChanges } from '@/features/inventory/repo';
import { applyDelta } from '@/features/inventory/stock-state';
import { currentUserId } from '@/lib/user';

import { AUTO_ACCEPT, bestMatch, normalise, type MatchCandidate } from './match';
import { parseReceiptText } from './parse';

export function queryReceipts(): Receipt[] {
  return getDb().select().from(receipts).orderBy(desc(receipts.purchased_at)).all();
}

export function queryReceipt(id: string): Receipt | null {
  return getDb().select().from(receipts).where(eq(receipts.id, id)).get() ?? null;
}

export function queryLines(receiptId: string): ReceiptLine[] {
  return getDb()
    .select()
    .from(receiptLines)
    .where(eq(receiptLines.receipt_id, receiptId))
    .orderBy(asc(receiptLines.sort_order))
    .all();
}

export function createReceipt(
  listId: string | null = null,
  retailer: string | null = null,
): string {
  const id = newId();
  commit([
    {
      entity: 'receipts',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        retailer,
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
  return id;
}

export function updateReceipt(id: string, values: Partial<Omit<Receipt, 'id' | 'user_id'>>) {
  commit([{ entity: 'receipts', op: 'patch', key: { id }, values }]);
}

/** A product as a match candidate: its names plus the receipt spellings learned for it. */
function candidateFor(p: Product): MatchCandidate {
  return {
    id: p.id,
    name: p.name,
    brand: p.brand,
    aliases: [...(p.receipt_names ?? []), ...(p.full_name ? [p.full_name] : [])],
  };
}

/** Upper-case, single-spaced receipt spelling, as stored in products.receipt_names. */
export function receiptName(rawText: string): string {
  return (rawText.split('\n')[0] ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
}

const MAX_RECEIPT_NAMES = 12;

/** Text the user's own past confirmed receipts (and products' learned names) mapped to a product. */
function learnedMatches(): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of getDb().select().from(products).all()) {
    for (const name of p.receipt_names ?? []) map.set(normalise(name), p.id);
  }
  const rows = getDb()
    .select({ line: receiptLines, receipt: receipts })
    .from(receiptLines)
    .innerJoin(receipts, eq(receipts.id, receiptLines.receipt_id))
    .all();
  for (const { line, receipt } of rows) {
    if (receipt.parse_state === 'confirmed' && line.product_id)
      map.set(normalise(line.raw_text.split('\n')[0] ?? ''), line.product_id);
  }
  return map;
}

/** Replace the receipt's lines with the parsed text and match them. Confirmed receipts are locked. */
export function applyReceiptText(
  receiptId: string,
  text: string,
): { lines: number; skipped: string[]; balanced: boolean | null; flagged: number } {
  const receipt = queryReceipt(receiptId);
  if (!receipt || receipt.parse_state === 'confirmed') {
    return { lines: 0, skipped: [], balanced: null, flagged: 0 };
  }
  const parsed = parseReceiptText(text);
  const candidates = getDb().select().from(products).all().map(candidateFor);
  const learned = learnedMatches();
  const userId = currentUserId();
  const changes: Change[] = queryLines(receiptId).map((l) => ({
    entity: 'receipt_lines' as const,
    op: 'delete' as const,
    key: { id: l.id },
  }));
  parsed.lines.forEach((line, index) => {
    const match = line.kind === 'item' ? bestMatch(line.name, candidates, learned) : null;
    changes.push({
      entity: 'receipt_lines',
      op: 'put',
      row: {
        id: newId(),
        user_id: userId,
        receipt_id: receiptId,
        raw_text:
          line.kind === 'item'
            ? line.name
            : `${line.kind === 'deposit' ? '[Deposit] ' : '[Discount] '}${line.name}`,
        product_id: match?.productId ?? null,
        quantity: line.quantity,
        unit_price_cents: line.unitPriceCents,
        line_total_cents: line.totalCents,
        confidence: match?.confidence ?? null,
        // The parser flags lines it isn't sure of (quantity mismatch, unclear name); those are
        // checked even when the product match itself is confident.
        needs_review:
          line.needsReview ||
          (line.kind === 'item' ? !(match && match.confidence >= AUTO_ACCEPT) : false),
        sort_order: index,
        location_id: null,
      },
    });
  });
  changes.push({
    entity: 'receipts',
    op: 'patch',
    key: { id: receiptId },
    values: {
      raw_text: text,
      parse_state: 'parsed',
      total_cents: parsed.totalCents ?? parsed.computedCents,
      deposit_cents: parsed.depositCents,
      discount_cents: parsed.discountCents,
      ...(parsed.date ? { purchased_at: new Date(`${parsed.date}T12:00:00`).toISOString() } : {}),
    },
  });
  commit(changes);
  return {
    lines: parsed.lines.length,
    skipped: parsed.skipped,
    balanced: parsed.balanced,
    flagged: parsed.lines.filter((l) => l.needsReview).length,
  };
}

export function addManualLine(
  receiptId: string,
  name: string,
  quantity: number,
  totalCents: number,
) {
  const lines = queryLines(receiptId);
  const candidates = getDb().select().from(products).all().map(candidateFor);
  const match = bestMatch(name, candidates, learnedMatches());
  // The total follows the typed lines until the user sets a different one (a coupon, a rounding):
  // without it the receipt cannot be confirmed, and one typed line should be enough.
  const linesSum = lines.reduce((sum, l) => sum + (l.line_total_cents ?? 0), 0);
  const currentTotal = queryReceipt(receiptId)?.total_cents ?? null;
  const totalFollowsLines = currentTotal === null || currentTotal === linesSum;
  commit([
    {
      entity: 'receipt_lines',
      op: 'put',
      row: {
        id: newId(),
        user_id: currentUserId(),
        receipt_id: receiptId,
        raw_text: name.trim(),
        product_id: match?.productId ?? null,
        quantity,
        unit_price_cents: quantity > 0 ? Math.round(totalCents / quantity) : totalCents,
        line_total_cents: totalCents,
        confidence: match?.confidence ?? null,
        needs_review: !(match && match.confidence >= AUTO_ACCEPT),
        sort_order: Math.max(-1, ...lines.map((l) => l.sort_order)) + 1,
        location_id: null,
      },
    },
    {
      entity: 'receipts',
      op: 'patch',
      key: { id: receiptId },
      values: {
        parse_state: 'manual',
        ...(totalFollowsLines ? { total_cents: linesSum + totalCents } : {}),
      },
    },
  ]);
}

export function updateLine(
  id: string,
  values: Partial<
    Pick<
      ReceiptLine,
      | 'product_id'
      | 'quantity'
      | 'line_total_cents'
      | 'unit_price_cents'
      | 'location_id'
      | 'needs_review'
      | 'confidence'
    >
  >,
) {
  commit([{ entity: 'receipt_lines', op: 'patch', key: { id }, values }]);
}

export function deleteLine(id: string) {
  commit([{ entity: 'receipt_lines', op: 'delete', key: { id } }]);
}

export function isAdjustment(line: ReceiptLine): boolean {
  return line.raw_text.startsWith('[Deposit]') || line.raw_text.startsWith('[Discount]');
}

/**
 * Confirm once: every matched line adds its quantity to stock as a purchase event whose
 * client_id is derived from the receipt line, so a retry or a second tap can't add it twice.
 */
export function confirmReceipt(
  receiptId: string,
): { added: number; unresolved: number } | 'already' {
  const receipt = queryReceipt(receiptId);
  if (!receipt) return { added: 0, unresolved: 0 };
  if (receipt.parse_state === 'confirmed') return 'already';
  const db = getDb();
  const userId = currentUserId();
  const lines = queryLines(receiptId).filter((l) => !isAdjustment(l));
  const changes: Change[] = [];
  let added = 0;
  // Items as they will be after the earlier lines of this receipt (two lines can hit one item).
  const working = new Map<string, StockItem>();
  for (const line of lines) {
    if (!line.product_id || line.needs_review) continue;
    const product = db.select().from(products).where(eq(products.id, line.product_id)).get();
    if (!product) continue;
    const quantity =
      line.quantity && line.quantity > 0 ? Math.max(1, Math.round(line.quantity)) : 1;
    const existingAny = db
      .select()
      .from(stockItems)
      .where(eq(stockItems.product_id, product.id))
      .all();
    const locationId = line.location_id ?? existingAny[0]?.location_id ?? null;
    const key = `${product.id}|${locationId ?? ''}`;
    let item = working.get(key) ?? existingAny.find((i) => i.location_id === locationId);
    if (!item) {
      item = {
        id: newId(),
        user_id: userId,
        product_id: product.id,
        location_id: locationId,
        unopened: 0,
        open_fraction: 0,
        state: 'unknown',
        updated_at: nowIso(),
      };
      changes.push({ entity: 'stock_items', op: 'put', row: item });
    }
    changes.push(
      ...eventChanges(
        item,
        product.min_unopened,
        quantity,
        0,
        'purchase',
        `receipt:${receiptId}:${line.id}`,
      ),
    );
    working.set(key, { ...item, ...applyDelta(item, quantity, 0, product.min_unopened) });
    added += 1;
  }
  if (receipt.list_id) {
    const listItems = db
      .select()
      .from(shoppingListItems)
      .where(and(eq(shoppingListItems.list_id, receipt.list_id)))
      .all();
    for (const line of lines) {
      const listItem = listItems.find((li) => li.product_id && li.product_id === line.product_id);
      if (listItem) {
        changes.push({
          entity: 'shopping_list_items',
          op: 'patch',
          key: { id: listItem.id },
          values: { state: 'purchased', actual_price_cents: line.unit_price_cents },
        });
      }
    }
  }
  // Remember each confirmed line's receipt spelling on its product, so the next receipt from any
  // device matches it straight away.
  const learnedNames = new Map<string, Set<string>>();
  for (const line of lines) {
    if (!line.product_id || line.needs_review) continue;
    const name = receiptName(line.raw_text);
    if (name.length < 2) continue;
    const set = learnedNames.get(line.product_id) ?? new Set<string>();
    set.add(name);
    learnedNames.set(line.product_id, set);
  }
  learnedNames.forEach((names, productId) => {
    const product = db.select().from(products).where(eq(products.id, productId)).get();
    if (!product) return;
    const current = product.receipt_names ?? [];
    const next = [...new Set([...current, ...names])].slice(-MAX_RECEIPT_NAMES);
    if (next.length !== current.length || next.some((n, i) => n !== current[i]))
      changes.push({
        entity: 'products',
        op: 'patch',
        key: { id: productId },
        values: { receipt_names: next },
      });
  });
  changes.push({
    entity: 'receipts',
    op: 'patch',
    key: { id: receiptId },
    values: { parse_state: 'confirmed', confirmed_at: nowIso() },
  });
  // The local stock row must exist before its event is applied locally: commit in order.
  commit(changes);
  return { added, unresolved: lines.filter((l) => !l.product_id || l.needs_review).length };
}

export function deleteReceipt(id: string) {
  const lines = queryLines(id);
  commit([
    ...lines.map((l) => ({
      entity: 'receipt_lines' as const,
      op: 'delete' as const,
      key: { id: l.id },
    })),
    { entity: 'receipts', op: 'delete', key: { id } },
  ]);
}
