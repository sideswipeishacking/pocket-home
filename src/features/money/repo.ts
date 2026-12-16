/** Spending from the user's own confirmed receipts, against their own budgets. Nothing estimated. */
import { eq } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { newId } from '@/db/ids';
import { commit } from '@/db/mutate';
import { budgets, receipts, shoppingLists } from '@/db/schema';
import { currentUserId } from '@/lib/user';

export function monthKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function queryMoney(month: string) {
  const confirmed = getDb()
    .select()
    .from(receipts)
    .all()
    .filter(
      (r) => r.parse_state === 'confirmed' && r.purchased_at && monthKey(r.purchased_at) === month,
    );
  const spent = confirmed.reduce((s, r) => s + (r.total_cents ?? 0), 0);
  const budget = getDb().select().from(budgets).where(eq(budgets.month, month)).get() ?? null;
  const lists = getDb().select().from(shoppingLists).all();
  const trips = confirmed
    .map((r) => ({ receipt: r, list: lists.find((l) => l.id === r.list_id) ?? null }))
    .sort((a, b) => (b.receipt.purchased_at ?? '').localeCompare(a.receipt.purchased_at ?? ''));
  const pending = getDb()
    .select()
    .from(receipts)
    .all()
    .filter((r) => r.parse_state !== 'confirmed');
  return { spent, budget, trips, pending };
}

/** Last six months of confirmed spending, oldest first. */
export function monthlyHistory(now = new Date(), months = 6) {
  const all = getDb()
    .select()
    .from(receipts)
    .all()
    .filter((r) => r.parse_state === 'confirmed' && r.purchased_at);
  const budgetRows = getDb().select().from(budgets).all();
  const out: { month: string; spent: number; budget: number | null }[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const key = monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1));
    out.push({
      month: key,
      spent: all
        .filter((r) => monthKey(r.purchased_at!) === key)
        .reduce((s, r) => s + (r.total_cents ?? 0), 0),
      budget: budgetRows.find((b) => b.month === key)?.amount_cents ?? null,
    });
  }
  return out;
}

export function setBudget(month: string, cents: number | null) {
  const existing = getDb().select().from(budgets).where(eq(budgets.month, month)).get();
  if (cents === null) {
    if (existing) commit([{ entity: 'budgets', op: 'delete', key: { id: existing.id } }]);
    return;
  }
  commit([
    existing
      ? {
          entity: 'budgets',
          op: 'patch',
          key: { id: existing.id },
          values: { amount_cents: cents },
        }
      : {
          entity: 'budgets',
          op: 'put',
          row: { id: newId(), user_id: currentUserId(), month, amount_cents: cents },
        },
  ]);
}
