/** How close a deadline is, in words and a tone (pure). */
import { daysBetween } from './rules';
import { dayText } from './deadlines';

export type DeadlineTone = 'danger' | 'warning' | 'info' | 'success';

export type DeadlineStatus = {
  tone: DeadlineTone;
  /** "today", "in 12 days", "3 days ago", "on 1 Feb 2027" */
  when: string;
  /** "Overdue", "Due soon", "Can be done now", "Coming up" */
  label: string;
  days: number;
};

export function deadlineStatus(
  d: { due_on: string; window_from: string | null },
  today: string,
): DeadlineStatus {
  const days = daysBetween(today, d.due_on);
  const when =
    days === 0
      ? 'today'
      : days === 1
        ? 'tomorrow'
        : days === -1
          ? 'yesterday'
          : days < 0
            ? `${-days} days ago`
            : days <= 60
              ? `in ${days} days`
              : `on ${dayText(d.due_on)}`;
  if (days < 0) return { tone: 'danger', when, label: 'Overdue', days };
  if (days <= 14) return { tone: 'warning', when, label: 'Due soon', days };
  if (d.window_from && d.window_from <= today) {
    return { tone: 'info', when, label: 'Can be done now', days };
  }
  return { tone: days <= 45 ? 'info' : 'success', when, label: 'Coming up', days };
}

/** Euro amount from cents, Austrian style: "1.234,50 €". */
export function euro(cents: number): string {
  return `${(cents / 100).toLocaleString('de-AT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
}

/** A car reminder sent on `on` (a reminder date of the deadline): title and body. */
export function reminderText(
  d: { title: string; detail: string | null; due_on: string; window_from: string | null },
  on: string,
): { title: string; body: string } {
  const days = daysBetween(on, d.due_on);
  const body = d.detail ?? `Due ${dayText(d.due_on)}.`;
  if (d.window_from && on === d.window_from && days > 14) {
    return {
      title: `${d.title}: can be done from today`,
      body: `Due by ${dayText(d.due_on)}. ${body}`,
    };
  }
  if (days < 0) return { title: `${d.title}: was due ${dayText(d.due_on)}`, body };
  const when =
    days === 0
      ? 'today'
      : days === 1
        ? 'tomorrow'
        : days <= 60
          ? `in ${days} days`
          : `on ${dayText(d.due_on)}`;
  return { title: `${d.title}: ${when}`, body };
}
