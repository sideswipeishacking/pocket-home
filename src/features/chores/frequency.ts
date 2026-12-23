/**
 * How often tasks were done in a period, compared with how often they were planned. "Planned"
 * comes from each task's current schedule, from when the task was added up to now; "done" and "skipped" from what was ticked
 * off or skipped for occurrences due in the period. Later parts of a period that reach past now
 * are counted as still to come.
 */
import { getDb } from '@/db/client';
import { choreOccurrences, type ChoreOccurrence } from '@/db/schema';
import { readChores, readScheduleContext } from '@/features/household/context';
import { taskKindShown } from '@/features/modules/features';
import { readFeatures } from '@/features/modules/useFeatures';
import { currentUserId } from '@/lib/user';

import { occurrencesBetween, type ChoreLike, type ScheduleContext } from './rules';

export type FrequencyRow = {
  choreId: string;
  title: string;
  /** Occurrences due between the start of the period and now (or its end, if earlier). */
  planned: number;
  done: number;
  skipped: number;
  /** Occurrences later in the period than now. */
  upcoming: number;
};

export type FrequencySummary = { rows: FrequencyRow[]; planned: number; done: number };

/** Kinds left out: bin reminders follow the collection dates, not a task you do. */
const LEFT_OUT = new Set(['collection']);

/** Pure: the rows for a period from the tasks, their records and the schedule. */
export function frequencyRows(
  tasks: readonly (ChoreLike & { created_at?: string | null })[],
  records: readonly Pick<ChoreOccurrence, 'chore_id' | 'due_at' | 'completed_at' | 'skipped_at'>[],
  from: Date,
  to: Date,
  now: Date,
  ctx: ScheduleContext,
): FrequencySummary {
  const pastEnd = to < now ? to : now;
  const fromIso = from.toISOString();
  const toIso = to.toISOString();
  const rows: FrequencyRow[] = [];
  for (const task of tasks) {
    if (LEFT_OUT.has(task.kind)) continue;
    // A task added during the period was not planned before it existed.
    const added = task.created_at ? new Date(task.created_at) : null;
    const start = added && added > from ? added : from;
    const planned = pastEnd > start ? occurrencesBetween(task, start, pastEnd, ctx).length : 0;
    const upcoming =
      to > now ? occurrencesBetween(task, now > start ? now : start, to, ctx).length : 0;
    let done = 0;
    let skipped = 0;
    for (const r of records) {
      if (r.chore_id !== task.id || r.due_at < fromIso || r.due_at >= toIso) continue;
      if (r.completed_at) done += 1;
      else if (r.skipped_at) skipped += 1;
    }
    if (planned + upcoming + done + skipped === 0) continue;
    rows.push({ choreId: task.id, title: task.title, planned, done, skipped, upcoming });
  }
  rows.sort((a, b) => b.planned - a.planned || a.title.localeCompare(b.title));
  return {
    rows,
    planned: rows.reduce((n, r) => n + r.planned, 0),
    done: rows.reduce((n, r) => n + r.done, 0),
  };
}

/** Done vs planned per task for [from, to). */
export function taskFrequency(from: Date, to: Date, now = new Date()): FrequencySummary {
  const ctx = readScheduleContext(currentUserId());
  const { on } = readFeatures();
  const tasks = readChores().filter((c) => taskKindShown(c.kind, on));
  const records = getDb().select().from(choreOccurrences).all();
  return frequencyRows(tasks, records, from, to, now, ctx);
}

/** Share done, 0..1, for a row's bar (more done than planned shows a full bar). */
export function doneShare(row: Pick<FrequencyRow, 'planned' | 'done'>): number {
  if (row.planned === 0) return row.done > 0 ? 1 : 0;
  return Math.min(1, row.done / row.planned);
}
