/**
 * Chore schedule engine. Rules are data (chores.rule, editable in Settings), never hard-coded
 * times. Every occurrence is computed as a wall-clock time in the household's time zone, so a
 * 06:00 reminder stays at 06:00 across daylight-saving changes.
 */
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // ISO: 1 = Monday

export type Rule =
  | { type: 'weekdays'; days: number[]; time: string; respectWake?: boolean }
  | { type: 'school' }
  | { type: 'every_n_weeks'; weeks: number; weekday: number; time: string }
  | {
      type: 'nth_weekday';
      nth: number;
      weekday: number;
      time: string;
      everyMonths: number;
      startMonth: number;
    }
  | { type: 'every_n_days'; days: number; time: string }
  /** A day of the month (a day past the month's end means its last day). */
  | { type: 'monthly_day'; day: number; time: string; everyMonths: number; startMonth: number }
  /** One time only. */
  | { type: 'once'; date: string; time: string }
  | { type: 'collection'; eveningTime: string; morningTime: string };

export type ScheduleContext = {
  timeZone: string;
  /** Work times per ISO weekday (stored in school_timetable: the schedule began as school times). */
  timetable: { weekday: number; finish_time: string; start_time?: string | null }[];
  exceptions: {
    starts_on: string;
    ends_on: string;
    kind: 'holiday' | 'override';
    finish_time: string | null;
    start_time?: string | null;
  }[];
  travelOffsetMinutes: number;
  wake: { weekday: string; weekend: string };
  collections: { id: string; collection_date: string; ready_at: string | null; name: string }[];
};

export type ChoreLike = {
  id: string;
  title: string;
  kind: string;
  rule: unknown;
  anchor_date: string | null;
  window_minutes: number;
  is_active: boolean;
};

export type Occurrence = {
  choreId: string;
  title: string;
  kind: string;
  dueAt: Date;
  /** Local calendar date, yyyy-MM-dd. */
  date: string;
  windowMinutes: number;
  /** Why this time: shown in the UI and in the notification. */
  reason: string;
  collection?: {
    phase: 'evening' | 'morning';
    collectionIds: string[];
    names: string[];
    ready: boolean;
  };
};

const TIME = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function hhmm(time: string): string {
  const match = TIME.exec(time);
  if (!match) throw new Error(`Bad time ${time}`);
  return `${match[1]}:${match[2]}`;
}

export function minutesOf(time: string): number {
  const [h, m] = hhmm(time).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function timeFromMinutes(total: number): string {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Parse a stored rule; unknown or broken rules give null (the chore is then skipped, not crashed). */
export function parseRule(value: unknown): Rule | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  const time = (v: unknown) => typeof v === 'string' && TIME.test(v);
  const int = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
  switch (r.type) {
    case 'weekdays':
      return Array.isArray(r.days) && r.days.every((d) => int(d, 1, 7)) && time(r.time)
        ? {
            type: 'weekdays',
            days: r.days as number[],
            time: r.time as string,
            respectWake: r.respectWake === true,
          }
        : null;
    case 'school':
      return { type: 'school' };
    case 'every_n_weeks':
      return int(r.weeks, 1, 52) && int(r.weekday, 1, 7) && time(r.time)
        ? {
            type: 'every_n_weeks',
            weeks: r.weeks as number,
            weekday: r.weekday as number,
            time: r.time as string,
          }
        : null;
    case 'nth_weekday':
      return int(r.nth, 1, 5) &&
        int(r.weekday, 1, 7) &&
        time(r.time) &&
        int(r.everyMonths, 1, 12) &&
        int(r.startMonth, 1, 12)
        ? {
            type: 'nth_weekday',
            nth: r.nth as number,
            weekday: r.weekday as number,
            time: r.time as string,
            everyMonths: r.everyMonths as number,
            startMonth: r.startMonth as number,
          }
        : null;
    case 'every_n_days':
      return int(r.days, 1, 365) && time(r.time)
        ? { type: 'every_n_days', days: r.days as number, time: r.time as string }
        : null;
    case 'monthly_day':
      return int(r.day, 1, 31) &&
        time(r.time) &&
        int(r.everyMonths, 1, 12) &&
        int(r.startMonth, 1, 12)
        ? {
            type: 'monthly_day',
            day: r.day as number,
            time: r.time as string,
            everyMonths: r.everyMonths as number,
            startMonth: r.startMonth as number,
          }
        : null;
    case 'once':
      return typeof r.date === 'string' && DATE.test(r.date) && time(r.time)
        ? { type: 'once', date: r.date, time: r.time as string }
        : null;
    case 'collection':
      return time(r.eveningTime) && time(r.morningTime)
        ? {
            type: 'collection',
            eveningTime: r.eveningTime as string,
            morningTime: r.morningTime as string,
          }
        : null;
    default:
      return null;
  }
}

/** Days in the month of a yyyy-MM-dd date. */
export function daysInMonth(date: string): number {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, m ?? 1, 0)).getUTCDate();
}

/** Calendar arithmetic on yyyy-MM-dd strings (UTC based, so no time zone can shift the day). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days);
  return new Date(t).toISOString().slice(0, 10);
}

export function isoWeekday(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  return (day === 0 ? 7 : day) as Weekday;
}

export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  return Math.round((tb - ta) / 86_400_000);
}

export function localDate(at: Date, timeZone: string): string {
  return formatInTimeZone(at, timeZone, 'yyyy-MM-dd');
}

export function localTime(at: Date, timeZone: string): string {
  return formatInTimeZone(at, timeZone, 'HH:mm');
}

/** The instant a wall-clock time happens on a local date. */
export function atLocal(date: string, time: string, timeZone: string): Date {
  return fromZonedTime(`${date}T${hhmm(time)}:00`, timeZone);
}

const DAY_NAMES = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
export const dayName = (weekday: number) => DAY_NAMES[weekday] ?? '';
const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth'];

/** 1 → "1st", 22 → "22nd". */
export function ordinalDay(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** Start assumed for work days saved before work times had a start (shown as such in Settings). */
export const DEFAULT_WORK_START = '08:00';

export type WorkHours = {
  start: string;
  finish: string;
  why: 'work times' | 'changed hours';
  /** True when no start was saved and DEFAULT_WORK_START is used. */
  startAssumed: boolean;
};

/** Work hours on a date, after days off and changed hours; null when it isn't a work day. */
export function workHours(date: string, ctx: ScheduleContext): WorkHours | null {
  const covering = ctx.exceptions.filter((e) => e.starts_on <= date && e.ends_on >= date);
  if (covering.some((e) => e.kind === 'holiday')) return null;
  const row = ctx.timetable.find((t) => t.weekday === isoWeekday(date));
  const override = covering.find((e) => e.kind === 'override' && e.finish_time);
  const finish = override?.finish_time ?? row?.finish_time;
  if (!finish) return null;
  const start = override?.start_time ?? row?.start_time ?? null;
  return {
    start: start ? hhmm(start) : DEFAULT_WORK_START,
    finish: hhmm(finish),
    why: override ? 'changed hours' : 'work times',
    startAssumed: !start,
  };
}

/** Work finish time on a date; null when it isn't a work day. */
export function schoolFinish(
  date: string,
  ctx: ScheduleContext,
): { time: string; why: string } | null {
  const hours = workHours(date, ctx);
  return hours ? { time: hours.finish, why: hours.why } : null;
}

/** The work hours an instant falls in (local time, start inclusive, finish exclusive), if any. */
export function duringWork(at: Date, ctx: ScheduleContext): (WorkHours & { date: string }) | null {
  const date = localDate(at, ctx.timeZone);
  const hours = workHours(date, ctx);
  if (!hours) return null;
  const start = minutesOf(hours.start);
  const finish = minutesOf(hours.finish);
  if (start >= finish) return null;
  const m = minutesOf(localTime(at, ctx.timeZone));
  return m >= start && m < finish ? { ...hours, date } : null;
}

/**
 * Nothing is planned or sent during work: an instant inside work hours moves to when you are
 * home (finish + travel time). Anything else is returned unchanged.
 */
export function afterWork(at: Date, ctx: ScheduleContext): { at: Date; finish: string } | null {
  const work = duringWork(at, ctx);
  if (!work) return null;
  const home = timeFromMinutes(minutesOf(work.finish) + ctx.travelOffsetMinutes);
  return { at: atLocal(work.date, home, ctx.timeZone), finish: work.finish };
}

function occurrenceOn(
  chore: ChoreLike,
  rule: Rule,
  date: string,
  ctx: ScheduleContext,
): Occurrence[] {
  const weekday = isoWeekday(date);
  const base = {
    choreId: chore.id,
    title: chore.title,
    kind: chore.kind,
    date,
    windowMinutes: chore.window_minutes,
  };
  const at = (time: string, reason: string): Occurrence => {
    const dueAt = atLocal(date, time, ctx.timeZone);
    const moved = rule.type === 'school' ? null : afterWork(dueAt, ctx);
    if (!moved) return { ...base, dueAt, reason };
    return {
      ...base,
      dueAt: moved.at,
      reason: `${reason}, moved after work (ends ${moved.finish} + ${ctx.travelOffsetMinutes} min travel)`,
    };
  };

  switch (rule.type) {
    case 'weekdays': {
      if (!rule.days.includes(weekday)) return [];
      let time = hhmm(rule.time);
      let reason = `Every ${rule.days.map(dayName).join(', ')} at ${time}`;
      if (rule.respectWake) {
        const wake = hhmm(weekday >= 6 ? ctx.wake.weekend : ctx.wake.weekday);
        if (minutesOf(wake) > minutesOf(time)) {
          reason = `${reason}, moved to your wake time ${wake}`;
          time = wake;
        }
      }
      return [at(time, reason)];
    }
    case 'school': {
      const finish = schoolFinish(date, ctx);
      if (!finish) return [];
      const time = timeFromMinutes(minutesOf(finish.time) + ctx.travelOffsetMinutes);
      return [
        at(
          time,
          `Work ends ${finish.time} (${finish.why}) + ${ctx.travelOffsetMinutes} min travel`,
        ),
      ];
    }
    case 'every_n_weeks': {
      if (weekday !== rule.weekday || !chore.anchor_date) return [];
      const diff = daysBetween(chore.anchor_date, date);
      if (diff < 0 || Math.floor(diff / 7) % rule.weeks !== 0) return [];
      return [
        at(
          rule.time,
          `Every ${rule.weeks === 2 ? 'second' : `${rule.weeks}th`} ${dayName(rule.weekday)} from ${chore.anchor_date}`,
        ),
      ];
    }
    case 'nth_weekday': {
      if (weekday !== rule.weekday) return [];
      const day = Number(date.slice(8, 10));
      if (Math.ceil(day / 7) !== rule.nth) return [];
      const month = Number(date.slice(5, 7));
      if (
        (((month - rule.startMonth) % rule.everyMonths) + rule.everyMonths) % rule.everyMonths !==
        0
      )
        return [];
      const every = rule.everyMonths === 1 ? 'every month' : `every ${rule.everyMonths} months`;
      return [at(rule.time, `The ${ORDINALS[rule.nth]} ${dayName(rule.weekday)}, ${every}`)];
    }
    case 'monthly_day': {
      const month = Number(date.slice(5, 7));
      if (
        (((month - rule.startMonth) % rule.everyMonths) + rule.everyMonths) % rule.everyMonths !==
        0
      )
        return [];
      const day = Math.min(rule.day, daysInMonth(date));
      if (Number(date.slice(8, 10)) !== day) return [];
      const every = rule.everyMonths === 1 ? 'every month' : `every ${rule.everyMonths} months`;
      const which = day === rule.day ? `On the ${ordinalDay(rule.day)}` : 'On the last day';
      return [at(rule.time, `${which}, ${every}`)];
    }
    case 'once':
      return date === rule.date ? [at(rule.time, `Once, on ${rule.date}`)] : [];
    case 'every_n_days': {
      if (!chore.anchor_date) return [];
      const diff = daysBetween(chore.anchor_date, date);
      if (diff < 0 || diff % rule.days !== 0) return [];
      return [at(rule.time, `Every ${rule.days} days from ${chore.anchor_date}`)];
    }
    case 'collection': {
      const out: Occurrence[] = [];
      const tomorrow = ctx.collections.filter((c) => c.collection_date === addDays(date, 1));
      if (tomorrow.length > 0) {
        out.push({
          ...at(rule.eveningTime, `Collection tomorrow: ${tomorrow.map((c) => c.name).join(', ')}`),
          collection: {
            phase: 'evening',
            collectionIds: tomorrow.map((c) => c.id),
            names: tomorrow.map((c) => c.name),
            ready: tomorrow.every((c) => !!c.ready_at),
          },
        });
      }
      const today = ctx.collections.filter((c) => c.collection_date === date);
      // The morning reminder only when something is not marked ready yet.
      const notReady = today.filter((c) => !c.ready_at);
      if (notReady.length > 0) {
        out.push({
          ...at(
            rule.morningTime,
            `Collection today, not marked ready: ${notReady.map((c) => c.name).join(', ')}`,
          ),
          collection: {
            phase: 'morning',
            collectionIds: notReady.map((c) => c.id),
            names: notReady.map((c) => c.name),
            ready: false,
          },
        });
      }
      return out;
    }
  }
}

/** All occurrences of a chore with due time in [from, to). */
export function occurrencesBetween(
  chore: ChoreLike,
  from: Date,
  to: Date,
  ctx: ScheduleContext,
): Occurrence[] {
  if (!chore.is_active) return [];
  const rule = parseRule(chore.rule);
  if (!rule) return [];
  const out: Occurrence[] = [];
  const last = localDate(to, ctx.timeZone);
  for (
    let date = addDays(localDate(from, ctx.timeZone), -1);
    date <= last;
    date = addDays(date, 1)
  ) {
    for (const occurrence of occurrenceOn(chore, rule, date, ctx)) {
      if (occurrence.dueAt >= from && occurrence.dueAt < to) out.push(occurrence);
    }
  }
  return out;
}

export function scheduleBetween(
  chores: ChoreLike[],
  from: Date,
  to: Date,
  ctx: ScheduleContext,
): Occurrence[] {
  return chores
    .flatMap((chore) => occurrencesBetween(chore, from, to, ctx))
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

/** Human summary of a rule for lists and settings. */
export function describeRule(
  rule: Rule | null,
  ctx?: Pick<ScheduleContext, 'travelOffsetMinutes'>,
): string {
  if (!rule) return 'Schedule not set';
  switch (rule.type) {
    case 'weekdays': {
      const days =
        rule.days.length === 7
          ? 'Every day'
          : rule.days.map((d) => dayName(d).slice(0, 3)).join(', ');
      return `${days} at ${hhmm(rule.time)}${rule.respectWake ? ' (or your wake time if later)' : ''}`;
    }
    case 'school':
      return `Work days: finish time + ${ctx?.travelOffsetMinutes ?? 60} min travel`;
    case 'every_n_weeks':
      return `Every ${rule.weeks === 1 ? '' : rule.weeks === 2 ? 'second ' : `${rule.weeks}th `}${dayName(rule.weekday)} at ${hhmm(rule.time)}`;
    case 'nth_weekday':
      return `${ORDINALS[rule.nth]![0]!.toUpperCase()}${ORDINALS[rule.nth]!.slice(1)} ${dayName(rule.weekday)} ${
        rule.everyMonths === 1 ? 'of every month' : `every ${rule.everyMonths} months`
      } at ${hhmm(rule.time)}`;
    case 'every_n_days':
      return `${rule.days === 1 ? 'Every day' : `Every ${rule.days} days`} at ${hhmm(rule.time)}`;
    case 'monthly_day':
      return `${rule.day >= 29 ? `The ${ordinalDay(rule.day)} (or the month's last day)` : `The ${ordinalDay(rule.day)}`} ${
        rule.everyMonths === 1 ? 'of every month' : `every ${rule.everyMonths} months`
      } at ${hhmm(rule.time)}`;
    case 'once':
      return `Once, ${rule.date} at ${hhmm(rule.time)}`;
    case 'collection':
      return `${hhmm(rule.eveningTime)} the evening before, ${hhmm(rule.morningTime)} on the day if not ready`;
  }
}
