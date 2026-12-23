/**
 * A task's own reminders: any number of times before it is due (0 = at the due time), and
 * optionally "remind until done", which repeats after the due time until it is ticked off. Pure:
 * the notification planner turns these into dated notifications.
 */

/** Offsets offered in the editor, in minutes before the due time. */
export const REMINDER_CHOICES = [0, 10, 30, 60, 120, 180, 720, 1440, 2880, 10080] as const;

/** "Remind until done" intervals offered in the editor, in minutes. */
export const NAG_CHOICES = [15, 30, 60, 120, 240] as const;

/** At most this many repeats per occurrence (the OS keeps a limited number pending). */
export const NAG_MAX = 6;

/** Repeats are only planned for occurrences due this soon; the rest follow as days pass. */
export const NAG_HORIZON_MS = 3 * 86_400_000;

export const MAX_REMINDERS = 8;

/** The offsets a task reminds at. A task saved before own reminders existed: at the time. */
export function reminderOffsets(reminders: readonly number[] | null | undefined): number[] {
  if (!reminders) return [0];
  const clean = reminders.filter((m) => Number.isInteger(m) && m >= 0 && m <= 43_200);
  return [...new Set(clean)].sort((a, b) => b - a).slice(0, MAX_REMINDERS);
}

/** "At the time", "10 min before", "2 hours before", "1 day before", "1 week before". */
export function describeOffset(minutes: number): string {
  if (minutes === 0) return 'At the time';
  if (minutes % 10_080 === 0) return plural(minutes / 10_080, 'week');
  if (minutes % 1440 === 0) return plural(minutes / 1440, 'day');
  if (minutes % 60 === 0) return plural(minutes / 60, 'hour');
  return `${minutes} min before`;
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'} before`;
}

/** "Every 30 min", "Every 2 hours". */
export function describeNag(minutes: number | null | undefined): string {
  if (!minutes) return 'Off';
  if (minutes % 60 === 0) return `Every ${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  return `Every ${minutes} min`;
}

/** Summary for the task list, e.g. "1 day before, at the time · until done". */
export function describeReminders(
  reminders: readonly number[] | null | undefined,
  nagMinutes: number | null | undefined,
): string {
  const offsets = reminderOffsets(reminders);
  const text = (offsets.length === 0 ? ['No reminder'] : offsets.map(describeOffset))
    .join(', ')
    .toLowerCase();
  const head = `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  return nagMinutes ? `${head} · until done` : head;
}

/** When the repeats after the due time (or after a snooze) go off. */
export function nagTimes(from: Date, nagMinutes: number | null | undefined, max = NAG_MAX): Date[] {
  if (!nagMinutes || nagMinutes < 5) return [];
  return Array.from(
    { length: max },
    (_, i) => new Date(from.getTime() + (i + 1) * nagMinutes * 60_000),
  );
}

/**
 * When the task is due, as seen from a reminder before it: "in 2 hours", "at 18:30",
 * "tomorrow at 10:00", "on Sat 12 Jun at 10:00". Dates are local yyyy-MM-dd.
 */
export function dueWhen(
  dueAt: Date,
  at: Date,
  dueDate: string,
  atDate: string,
  dueTime: string,
): string {
  const minutes = Math.round((dueAt.getTime() - at.getTime()) / 60_000);
  if (minutes <= 0) return 'now';
  if (dueDate === atDate) {
    if (minutes < 60) return `in ${minutes} min`;
    if (minutes % 60 === 0) return `in ${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
    return `at ${dueTime}`;
  }
  const [y, m, d] = atDate.split('-').map(Number);
  const tomorrow = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + 1))
    .toISOString()
    .slice(0, 10);
  if (dueDate === tomorrow) return `tomorrow at ${dueTime}`;
  const day = new Date(`${dueDate}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `on ${day} at ${dueTime}`;
}
