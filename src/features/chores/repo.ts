/** Chores: the computed schedule joined with what was done, and the edits behind Settings. */
import { and, asc, desc, eq, isNotNull, isNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import { newId, nowIso, stableId } from '@/db/ids';
import { commit, type Change } from '@/db/mutate';
import {
  choreOccurrences,
  chores,
  wasteCollections,
  wasteTypes,
  type Chore,
  type ChoreOccurrence,
  type ChoreSupply,
} from '@/db/schema';
import { readChores, readPrefs, readScheduleContext } from '@/features/household/context';
import { taskKindShown } from '@/features/modules/features';
import { readFeatures } from '@/features/modules/useFeatures';
import { readXp } from '@/features/rewards/history';
import type { XpSummary } from '@/features/rewards/xp';
import { currentUserId } from '@/lib/user';

import { addDays, localDate, scheduleBetween, type Occurrence, type Rule } from './rules';
import { returnSupplies, takeSupplies } from './supplies';

export type ScheduledItem = Occurrence & {
  record: ChoreOccurrence | null;
  status: 'done' | 'skipped' | 'snoozed' | 'open';
  checklist: string[];
  supplies: ChoreSupply[];
  /** Minutes before the due time (null: at the time only). */
  reminders: number[] | null;
  nagMinutes: number | null;
};

function recordKey(choreId: string, dueAt: string) {
  return `${choreId}|${dueAt}`;
}

export function querySchedule(from: Date, to: Date): ScheduledItem[] {
  const userId = currentUserId();
  const ctx = readScheduleContext(userId);
  // Task types turned off in Customize (airing, bins, weekend prep) leave Today, reminders and
  // widgets alike.
  const { on } = readFeatures();
  const all = readChores().filter((c) => taskKindShown(c.kind, on));
  const byId = new Map(
    getDb()
      .select()
      .from(chores)
      .all()
      .map((c) => [c.id, c]),
  );
  const records = new Map(
    getDb()
      .select()
      .from(choreOccurrences)
      .all()
      .map((r) => [recordKey(r.chore_id, r.due_at), r]),
  );
  return scheduleBetween(all, from, to, ctx).map((occ) => {
    const record = records.get(recordKey(occ.choreId, occ.dueAt.toISOString())) ?? null;
    const status: ScheduledItem['status'] = record?.completed_at
      ? 'done'
      : record?.skipped_at
        ? 'skipped'
        : record?.snoozed_until && record.snoozed_until > nowIso()
          ? 'snoozed'
          : 'open';
    const chore = byId.get(occ.choreId);
    return {
      ...occ,
      record,
      status,
      checklist: chore?.checklist ?? [],
      supplies: chore?.supplies ?? [],
      reminders: chore?.reminders ?? null,
      nagMinutes: chore?.nag_minutes ?? null,
    };
  });
}

/** Today (local) from now on, plus anything earlier today still open. */
export function queryToday(now = new Date()) {
  const tz = readScheduleContext(currentUserId()).timeZone;
  const today = localDate(now, tz);
  const start = new Date(now.getTime() - 18 * 3600_000);
  const end = new Date(now.getTime() + 36 * 3600_000);
  return querySchedule(start, end).filter((o) => o.date === today);
}

/**
 * Ticking a task off takes its items out of the inventory (once per occurrence); unticking gives
 * back exactly what was taken. Returns the stock changes and the occurrence's new record of it.
 */
function supplyChanges(
  choreId: string,
  wasDone: boolean,
  willBeDone: boolean,
  used: ChoreOccurrence['supplies_used'],
): { changes: Change[]; supplies_used?: ChoreOccurrence['supplies_used'] } {
  if (!wasDone && willBeDone && !used) {
    const chore = getDb().select().from(chores).where(eq(chores.id, choreId)).get();
    if (!chore || chore.supplies.length === 0) return { changes: [] };
    const taken = takeSupplies(chore.supplies);
    return { changes: taken.changes, supplies_used: taken.used };
  }
  if (wasDone && !willBeDone && used) {
    return { changes: returnSupplies(used), supplies_used: null };
  }
  return { changes: [] };
}

async function upsertRecord(
  occ: Pick<Occurrence, 'choreId' | 'dueAt'>,
  values: Partial<ChoreOccurrence>,
): Promise<void> {
  const dueAt = occ.dueAt.toISOString();
  const existing = getDb()
    .select()
    .from(choreOccurrences)
    .where(and(eq(choreOccurrences.chore_id, occ.choreId), eq(choreOccurrences.due_at, dueAt)))
    .get();
  const wasDone = !!existing?.completed_at;
  const willBeDone = 'completed_at' in values ? !!values.completed_at : wasDone;
  const supplies = supplyChanges(occ.choreId, wasDone, willBeDone, existing?.supplies_used ?? null);
  const next =
    'supplies_used' in supplies ? { ...values, supplies_used: supplies.supplies_used } : values;
  if (existing) {
    commit([
      { entity: 'chore_occurrences', op: 'patch', key: { id: existing.id }, values: next },
      ...supplies.changes,
    ]);
    return;
  }
  const id = await stableId(recordKey(occ.choreId, dueAt));
  commit([
    ...supplies.changes,
    {
      entity: 'chore_occurrences',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        chore_id: occ.choreId,
        due_at: dueAt,
        completed_at: null,
        skipped_at: null,
        checklist_done: [],
        snoozed_until: null,
        supplies_used: null,
        ...next,
      },
    },
  ]);
}

export const completeOccurrence = (occ: Pick<Occurrence, 'choreId' | 'dueAt'>) =>
  upsertRecord(occ, { completed_at: nowIso(), skipped_at: null, snoozed_until: null });
export const reopenOccurrence = (occ: Pick<Occurrence, 'choreId' | 'dueAt'>) =>
  upsertRecord(occ, { completed_at: null, skipped_at: null });
export const skipOccurrence = (occ: Pick<Occurrence, 'choreId' | 'dueAt'>) =>
  upsertRecord(occ, { skipped_at: nowIso() });
export const snoozeOccurrence = (occ: Pick<Occurrence, 'choreId' | 'dueAt'>, minutes = 15) =>
  upsertRecord(occ, { snoozed_until: new Date(Date.now() + minutes * 60_000).toISOString() });

/**
 * completed_at after a checklist tick. Ticking every step completes the task; un-ticking a step
 * reopens it only if the steps were what completed it. A task finished with "Done" stays done
 * while its steps are ticked or unticked (it used to reopen, taking its XP back).
 */
export function checklistCompletedAt(
  items: readonly string[],
  before: ReadonlySet<string>,
  after: ReadonlySet<string>,
  completedAt: string | null,
  now: string,
): string | null {
  const all = (set: ReadonlySet<string>) => items.length > 0 && items.every((i) => set.has(i));
  if (all(after)) return completedAt ?? now;
  return all(before) ? null : completedAt;
}

export async function toggleChecklistItem(occ: ScheduledItem, item: string): Promise<void> {
  const before = new Set(occ.record?.checklist_done ?? []);
  const done = new Set(before);
  if (done.has(item)) done.delete(item);
  else done.add(item);
  await upsertRecord(occ, {
    checklist_done: [...done],
    completed_at: checklistCompletedAt(
      occ.checklist,
      before,
      done,
      occ.record?.completed_at ?? null,
      nowIso(),
    ),
  });
}

export function queryHistory(limit = 60) {
  const names = new Map(
    getDb()
      .select()
      .from(chores)
      .all()
      .map((c) => [c.id, c.title]),
  );
  return getDb()
    .select()
    .from(choreOccurrences)
    .where(isNotNull(choreOccurrences.completed_at))
    .orderBy(desc(choreOccurrences.completed_at))
    .limit(limit)
    .all()
    .map((r) => ({ ...r, title: names.get(r.chore_id) ?? 'Removed task' }));
}

/**
 * XP is derived only from what was actually done (tasks, weekend prep, meals, food, receipts,
 * products). The rules and the level curve live in features/rewards/xp.ts.
 */
export function xpFromHistory(): XpSummary {
  return readXp();
}

/**
 * Weekend prep: one combined checklist of what Saturday and Sunday hold (chores and their
 * steps), shown from Thursday's preview; Friday's follow-up keeps only what is unfinished.
 */
export function weekendPrep(now = new Date()) {
  const userId = currentUserId();
  const tz = readScheduleContext(userId).timeZone;
  const today = localDate(now, tz);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay() || 7;
  const daysToSaturday = (6 - weekday + 7) % 7;
  const saturday = addDays(today, weekday === 7 ? -1 : daysToSaturday);
  const from = new Date(`${addDays(saturday, -1)}T00:00:00Z`);
  const to = new Date(`${addDays(saturday, 2)}T12:00:00Z`);
  const weekend = querySchedule(from, to).filter(
    (o) =>
      (o.date === saturday || o.date === addDays(saturday, 1)) &&
      !o.kind.startsWith('airing') &&
      o.kind !== 'collection',
  );
  const items: string[] = [];
  for (const o of weekend) {
    if (o.checklist.length > 0) items.push(...o.checklist.map((c) => `${o.title}: ${c}`));
    else items.push(o.title);
  }
  const preview = querySchedule(
    new Date(now.getTime() - 4 * 86_400_000),
    new Date(now.getTime() + 4 * 86_400_000),
  ).find(
    (o) =>
      o.kind === 'weekend_prep_preview' && o.date >= addDays(saturday, -2) && o.date <= saturday,
  );
  const done = new Set(preview?.record?.checklist_done ?? []);
  return {
    saturday,
    items,
    done,
    preview: preview ?? null,
    unfinished: items.filter((i) => !done.has(i)),
  };
}

export async function toggleWeekendItem(item: string, now = new Date()): Promise<void> {
  const prep = weekendPrep(now);
  if (!prep.preview) return;
  const done = new Set(prep.done);
  if (done.has(item)) done.delete(item);
  else done.add(item);
  await upsertRecord(prep.preview, {
    checklist_done: [...done],
    completed_at: checklistCompletedAt(
      prep.items,
      prep.done,
      done,
      prep.preview.record?.completed_at ?? null,
      nowIso(),
    ),
  });
}

/** In push mode the server needs real rows to send from: write the next 8 days (stable ids). */
export async function materialiseForPush(now = new Date()): Promise<void> {
  const prefs = readPrefs(currentUserId());
  if (prefs.delivery !== 'push') return;
  const upcoming = querySchedule(now, new Date(now.getTime() + 8 * 86_400_000));
  const changes: Change[] = [];
  const userId = currentUserId();
  for (const occ of upcoming) {
    if (occ.record) continue;
    changes.push({
      entity: 'chore_occurrences',
      op: 'put',
      row: {
        id: await stableId(recordKey(occ.choreId, occ.dueAt.toISOString())),
        user_id: userId,
        chore_id: occ.choreId,
        due_at: occ.dueAt.toISOString(),
        completed_at: null,
        skipped_at: null,
        checklist_done: [],
        snoozed_until: null,
      },
    });
  }
  // Untouched future rows whose time no longer matches the rules (a rule was edited).
  const keep = new Set(upcoming.map((o) => recordKey(o.choreId, o.dueAt.toISOString())));
  for (const r of getDb().select().from(choreOccurrences).all()) {
    const untouched =
      !r.completed_at && !r.skipped_at && !r.snoozed_until && r.checklist_done.length === 0;
    if (untouched && r.due_at > now.toISOString() && !keep.has(recordKey(r.chore_id, r.due_at))) {
      changes.push({ entity: 'chore_occurrences', op: 'delete', key: { id: r.id } });
    }
  }
  commit(changes, 'refresh');
}

// Editing ----------------------------------------------------------------------------------

/** The household's tasks, without removed default tasks. */
export function queryChores(): Chore[] {
  return getDb()
    .select()
    .from(chores)
    .where(isNull(chores.removed_at))
    .orderBy(asc(chores.sort_order))
    .all();
}

/** Default tasks the household removed; they can be brought back. */
export function queryRemovedChores(): Chore[] {
  return getDb()
    .select()
    .from(chores)
    .where(isNotNull(chores.removed_at))
    .orderBy(asc(chores.sort_order))
    .all();
}

/** Tasks that came with the app (as opposed to ones the household added). */
export const isDefaultChore = (chore: Pick<Chore, 'kind'>) => chore.kind !== 'custom';

/** Removes a default task: no reminders, not on Today; it can be restored with its history. */
export function removeChore(id: string) {
  commit([{ entity: 'chores', op: 'patch', key: { id }, values: { removed_at: nowIso() } }]);
}

export function restoreChore(id: string) {
  commit([{ entity: 'chores', op: 'patch', key: { id }, values: { removed_at: null } }]);
}

export function updateChore(
  id: string,
  values: Partial<
    Pick<
      Chore,
      | 'title'
      | 'rule'
      | 'is_active'
      | 'checklist'
      | 'anchor_date'
      | 'window_minutes'
      | 'preferred_time'
      | 'reminders'
      | 'nag_minutes'
      | 'supplies'
    >
  >,
) {
  commit([{ entity: 'chores', op: 'patch', key: { id }, values }]);
}

export type NewChore = {
  title: string;
  rule: Rule;
  anchorDate: string | null;
  reminders?: number[] | null;
  nagMinutes?: number | null;
  supplies?: ChoreSupply[];
  checklist?: string[];
  windowMinutes?: number;
};

export function addChore(input: NewChore): string {
  const all = getDb().select().from(chores).all();
  const id = newId();
  commit([
    {
      entity: 'chores',
      op: 'put',
      row: {
        id,
        user_id: currentUserId(),
        title: input.title.trim(),
        cadence: 'custom',
        interval_days: null,
        anchor_date: input.anchorDate,
        preferred_time: 'time' in input.rule ? input.rule.time : null,
        window_minutes: input.windowMinutes ?? 30,
        is_active: true,
        kind: 'custom',
        rule: input.rule,
        checklist: input.checklist ?? [],
        sort_order: Math.max(0, ...all.map((c) => c.sort_order)) + 10,
        reminders: input.reminders ?? null,
        nag_minutes: input.nagMinutes ?? null,
        supplies: input.supplies ?? [],
        removed_at: null,
        created_at: nowIso(),
      },
    },
  ]);
  return id;
}

export function deleteChore(id: string) {
  commit([{ entity: 'chores', op: 'delete', key: { id } }]);
}

// Waste collections ---------------------------------------------------------------------------

export function queryWaste() {
  const types = getDb().select().from(wasteTypes).all();
  const collections = getDb()
    .select()
    .from(wasteCollections)
    .orderBy(asc(wasteCollections.collection_date))
    .all();
  return { types, collections };
}

export function addWasteType(name: string, colour: string | null): string {
  const id = newId();
  commit([
    {
      entity: 'waste_types',
      op: 'put',
      row: { id, user_id: currentUserId(), name: name.trim(), colour },
    },
  ]);
  return id;
}

export function deleteWasteType(id: string) {
  const collections = getDb()
    .select()
    .from(wasteCollections)
    .where(eq(wasteCollections.waste_type_id, id))
    .all();
  commit([
    ...collections.map((c) => ({
      entity: 'waste_collections' as const,
      op: 'delete' as const,
      key: { id: c.id },
    })),
    { entity: 'waste_types', op: 'delete', key: { id } },
  ]);
}

export function addCollections(wasteTypeId: string, dates: string[]) {
  const existing = new Set(
    getDb()
      .select()
      .from(wasteCollections)
      .where(eq(wasteCollections.waste_type_id, wasteTypeId))
      .all()
      .map((c) => c.collection_date),
  );
  commit(
    dates
      .filter((d) => !existing.has(d))
      .map((date) => ({
        entity: 'waste_collections' as const,
        op: 'put' as const,
        row: {
          id: newId(),
          user_id: currentUserId(),
          waste_type_id: wasteTypeId,
          collection_date: date,
          source: 'manual',
          verified: true,
          ready_at: null,
        },
      })),
  );
}

export function deleteCollection(id: string) {
  commit([{ entity: 'waste_collections', op: 'delete', key: { id } }]);
}

export function markCollectionsReady(ids: string[], ready = true) {
  commit(
    ids.map((id) => ({
      entity: 'waste_collections' as const,
      op: 'patch' as const,
      key: { id },
      values: { ready_at: ready ? nowIso() : null },
    })),
  );
}
