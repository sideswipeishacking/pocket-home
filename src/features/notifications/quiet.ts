/** Quiet hours: nothing fires between start and end (local); a reminder due inside waits for the end. */
import { addDays, atLocal, localDate, localTime, minutesOf } from '@/features/chores/rules';

export function inQuietHours(at: Date, start: string, end: string, timeZone: string): boolean {
  const s = minutesOf(start);
  const e = minutesOf(end);
  if (s === e) return false;
  const m = minutesOf(localTime(at, timeZone));
  return s < e ? m >= s && m < e : m >= s || m < e;
}

export function afterQuietHours(at: Date, start: string, end: string, timeZone: string): Date {
  if (!inQuietHours(at, start, end, timeZone)) return at;
  const date = localDate(at, timeZone);
  const sameDayEnd = atLocal(date, end, timeZone);
  return sameDayEnd > at ? sameDayEnd : atLocal(addDays(date, 1), end, timeZone);
}
